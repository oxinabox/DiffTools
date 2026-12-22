// The only file that talks to the artifact database (claude.use("db"), claude.use("user")), so the real service's limits are all visible here.
// It defines functions only (no page, no S), so the node tests can run it against tests/dbstub.js. The real service is untested here.
//   drafts  data/users/<id>/drafts/<draftId>   private to the user (the page's owner's agent can still read it: SKILL.md tells it not to)
//   rows    review/<batch>/comments/<draftId>  one shared doc per comment, written first
//   marker  review/<batch>                     {status: "submitted", ...}, written last: no marker means the batch is not submitted
// A doc anyone with write access can put there is data, never markup: a row of the wrong shape is ignored, and the page told how many.
// shortcut: no `user` capability means no id to make a private path from, so drafts go under `drafts/` (shared) and records carry author null;
// upgrade by declaring `user`. Only the newest 40 submitted batches are listened to (a page may hold 64 subscriptions); older ones are not shown, and the page says so.
const BATCHES=40;
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what+' did not answer')),ms))]);
// The handle the page uses, or null when there is no db capability (not declared, signed out) or it does not answer in `ms`.
// `ms` is how long the db, the user and a comment row's write may take; the marker's write is waited for however long it takes (see submit).
const rowOk=d=>['node','path','text','body','tip','key'].every(k=>typeof d[k]==='string')&&(d.commit===null||typeof d.commit==='string')&&(d.side==='old'||d.side==='new')&&
 Number.isInteger(d.line)&&(d.author==null||typeof d.author==='string')&&typeof d.at==='number';
const openDb=async(api,ms=10000,writeMs=2*ms)=>{
 const db=await within(Promise.resolve(api?.use?.('db')),ms,'the database').catch(()=>null);
 if(!db)return null;
 // only a user capability that is not there (null) means drafts go to the shared path; one that fails or hangs must not, so this throws
 const user=await within(Promise.resolve(api.use('user')),ms,'the user capability'),author=user?await within(Promise.resolve(user.id()),ms,'the user id'):null,
  mine=author?`data/users/${author}/drafts`:'drafts',write=p=>within(p,writeMs,'a database write'),
  ids=(s,err)=>{const all=s.docs.map(d=>({...d.data(),id:d.id})),ok=all.filter(rowOk);
   if(ok.length<all.length)err?.(new Error(`${all.length-ok.length} comment rows with an unexpected shape were ignored`));return ok};
 return {author,
  watchDrafts:(fn,err)=>db.collection(mine).onSnapshot(s=>fn(ids(s,err)),err),
  putDraft:(id,data)=>write(db.doc(`${mine}/${id}`).set(data)),
  editDraft:(id,body)=>write(db.doc(`${mine}/${id}`).update({body})),
  dropDraft:id=>write(db.doc(`${mine}/${id}`).delete()),
  // Every submitted batch's rows, all together. A doc of `review` is a marker; its rows are listened to only once it says submitted, for the newest BATCHES markers.
  watchShared(fn,err){const by={},open=new Map(),emit=()=>fn(Object.values(by).flat());
   db.collection('review').onSnapshot(s=>{
    const sent=s.docs.filter(d=>d.data().status==='submitted').sort((a,b)=>(b.data().at??0)-(a.data().at??0)),keep=sent.slice(0,BATCHES);
    for(const [id,off] of open)if(!keep.some(d=>d.id===id)){if(typeof off==='function')off();open.delete(id);delete by[id]}
    for(const d of keep)if(!open.has(d.id))open.set(d.id,db.collection(`review/${d.id}/comments`).onSnapshot(c=>{if(open.has(d.id)){by[d.id]=ids(c,err);emit()}},err));
    if(sent.length>BATCHES)err?.(new Error(`Only the newest ${BATCHES} submitted batches are shown; ${sent.length-BATCHES} older ones are not`));emit()},err)},
  // Sequential and awaited, rows then marker: a throw (or a row's timeout) stops it before the marker. Retrying the same plan rewrites the same docs.
  // The marker's write has no time limit: giving up on it while it may still land would let a retry make a second batch of the same comment.
  async submit({rows,marker}){for(const r of rows)await write(db.doc(r.path).set(r.data));await db.doc(marker.path).set(marker.data)}}};
// What Submit writes for these drafts: {rows: [{path, data}], marker: {path, data}}. The marker names the nodes' tips the whole-diff comments were made on.
const planSubmit=(drafts,author,batch,now)=>({
 rows:drafts.map(({id,...d})=>({path:`review/${batch}/comments/${id}`,data:{...d,batch,author}})),
 marker:{path:`review/${batch}`,data:{status:'submitted',count:drafts.length,author,at:now,tips:Object.fromEntries(drafts.filter(d=>!d.commit).map(d=>[d.node,d.tip]))}}});
