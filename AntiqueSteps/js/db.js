// The only file that talks to the artifact database (claude.use("db"), claude.use("user")), so the real service's limits are all visible here.
// It defines functions only (no page, no S), so the node tests can run it against tests/dbstub.js. The real service is untested here.
//   drafts  data/users/<id>/drafts/<draftId>   private to the user (the page's owner's agent can still read it: SKILL.md tells it not to)
//   rows    review/<batch>/comments/<draftId>  one shared doc per comment, written first
//   marker  review/<batch>                     {status: "submitted", ...}, written last: no marker means the batch is not submitted
// shortcut: no `user` capability means no id to make a private path from, so drafts go under `drafts/` (shared) and records carry author null;
// upgrade by declaring `user`. Only the first 40 submitted batches are listened to (a page may hold 64 subscriptions); upgrade by listening to the newest.
const BATCHES=40;
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what+' did not answer')),ms))]);
// The handle the page uses, or null when there is no db capability (not declared, signed out) or it does not answer in `ms`.
const openDb=async(api,ms=10000)=>{
 const db=await within(Promise.resolve(api?.use?.('db')),ms,'the database').catch(()=>null);
 if(!db)return null;
 const user=await within(Promise.resolve(api.use('user')),ms,'the user capability').catch(()=>null),author=user?await user.id():null,
  mine=author?`data/users/${author}/drafts`:'drafts',ids=s=>s.docs.map(d=>({...d.data(),id:d.id})),
  write=(p,ms2=20000)=>within(p,ms2,'a database write');
 return {author,
  watchDrafts:(fn,err)=>db.collection(mine).onSnapshot(s=>fn(ids(s)),err),
  putDraft:(id,data)=>write(db.doc(`${mine}/${id}`).set(data)),
  editDraft:(id,body)=>write(db.doc(`${mine}/${id}`).update({body})),
  dropDraft:id=>write(db.doc(`${mine}/${id}`).delete()),
  // Every submitted batch's rows, all together. A doc of `review` is a marker; its rows are listened to only once it says submitted.
  watchShared(fn,err){const by={},open=new Set();
   db.collection('review').onSnapshot(s=>s.docs.forEach(d=>{
    if(d.data().status!=='submitted'||open.has(d.id)||open.size>=BATCHES)return;open.add(d.id);
    db.collection(`review/${d.id}/comments`).onSnapshot(c=>{by[d.id]=ids(c);fn(Object.values(by).flat())},err)}),err)},
  // Sequential and awaited, rows then marker: a throw stops it before the marker. Retrying the same plan rewrites the same docs.
  async submit({rows,marker}){for(const r of rows)await write(db.doc(r.path).set(r.data));await write(db.doc(marker.path).set(marker.data))}}};
// What Submit writes for these drafts: {rows: [{path, data}], marker: {path, data}}. The marker names the nodes' tips the whole-diff comments were made on.
const planSubmit=(drafts,author,batch,now)=>({
 rows:drafts.map(({id,...d})=>({path:`review/${batch}/comments/${id}`,data:{...d,batch,author}})),
 marker:{path:`review/${batch}`,data:{status:'submitted',count:drafts.length,author,at:now,tips:Object.fromEntries(drafts.filter(d=>!d.commit).map(d=>[d.node,d.tip]))}}});
