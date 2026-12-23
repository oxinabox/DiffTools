// The only file that talks to the artifact database (claude.use("db"), claude.use("user")), so the real service's limits are all visible here.
// It defines functions only (no page, no S), so the node tests can run it against tests/dbstub.js. The real service is untested here.
//   drafts  data/users/<id>/lists/drafts/<draftId>   private to the user (a collection's path has an odd number of segments, hence lists/; the page's owner's agent can still read it: SKILL.md tells it not to)
//   rows    review/<batch>/comments/<draftId>  one shared doc per comment, written first
//   marker  review/<batch>                     {status: "submitted", ...}, written last: no marker means the batch is not submitted
// A doc anyone with write access can put there is data, never markup: a row of the wrong shape is ignored, and the page told how many (the second argument of the watchers' callbacks).
// shortcut: no `user` capability means no id to make a private path from, so drafts go under `drafts/` (shared) and records carry author null;
// upgrade by declaring `user`. The newest 40 submitted batches are listened to live, older ones read once (a page may hold 64 subscriptions); a batch whose marker is later deleted stays shown until reload.
const BATCHES=40,FIELDS=['node','commit','tip','path','side','line','text','key','body','author','at','batch'];
const cached=c=>(c.metadata?.fromCache??c.fromCache)===true;   // a snapshot that may be empty or old: the service says so when it is offline
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what+' did not answer')),ms))]);
// The handle the page uses, or null when there is no db capability (not declared, signed out) or it does not answer in `ms`.
// `ms` is how long the db, the user and a comment row's write may take; the marker's write is waited for however long it takes (see submit).
const rowOk=d=>['node','path','text','body','tip','key'].every(k=>typeof d[k]==='string')&&(d.commit===null||typeof d.commit==='string')&&(d.side==='old'||d.side==='new')&&
 Number.isInteger(d.line)&&(d.author==null||typeof d.author==='string')&&typeof d.at==='number';
const openDb=async(api,ms=10000,writeMs=2*ms)=>{
 const db=await within(Promise.resolve(api?.use?.('db')),ms,'the database').catch(()=>null);
 if(!db)return null;
 // only a user capability that is not there (null) means drafts go to the shared path; one that fails or hangs must not, so this throws
 const user=await within(Promise.resolve(api.use('user')),ms,'the user capability'),author=user?await within(Promise.resolve(user.id()),ms,'the user id'):null;
 if(user&&!(typeof author==='string'&&author))throw new Error('the user capability gave no user id');
 const mine=author?`data/users/${author}/lists/drafts`:'drafts',drafts=db.collection(mine),write=p=>within(p,writeMs,'a database write'),
  // [rows of the right shape, how many were ignored]; the page keeps that count in its own state, so a save cannot wipe it
  // only the known fields are kept, so a row cannot carry a flag the page reads as its own (draft: true, status: ...)
  ids=s=>{const all=s.docs.map(d=>{const x=d.data();return {...Object.fromEntries(FIELDS.filter(k=>k in x).map(k=>[k,x[k]])),id:d.id}}),ok=all.filter(rowOk);return [ok,all.length-ok.length]};
 return {author,
  // fn(rows, ignored, answered): `answered` once a snapshot that is not from the cache has come; late() if none has in `ms` (the service gives no error when unreachable)
  watchDrafts:(fn,err,late)=>{let got=false;const t=setTimeout(()=>{if(!got)late?.()},ms);
   return drafts.onSnapshot(s=>{if(!cached(s)){got=true;clearTimeout(t)}fn(...ids(s),got)},err)},
  putDraft:(id,data)=>write(db.doc(`${mine}/${id}`).set(data)),
  editDraft:(id,body)=>write(db.doc(`${mine}/${id}`).update({body})),
  dropDraft:id=>write(db.doc(`${mine}/${id}`).delete()),
  // Every submitted batch's rows, all together. A doc of `review` is a marker; a batch is read only once its marker says submitted. Rows of a submitted batch
  // never change (the marker is written after them), so the newest BATCHES are listened to live and any older one is read once, one at a time, and let go.
  // Whatever has not had an answer that is not from the cache within `ms` (the marker list, a live batch, an older read) is reported, not taken for empty: the
  // third argument of fn is how many such reads there are, and retry() asks for them again. A live batch pushed out of the newest before its answer is read once.
  watchShared(fn,err){const by={},skipped={},have=new Set(),live=new Map(),seen=new Set(),later=[],failed=new Set();let reading=false,markerOff=null,attempt=0;
   const emit=()=>fn(Object.values(by).flat(),Object.values(skipped).reduce((a,b)=>a+b,0),failed.size),got_=(id,c)=>{[by[id],skipped[id]]=ids(c)},drop=off=>typeof off==='function'&&off();
   const pump=()=>{if(reading||!later.length)return;reading=true;const id=later.shift();let off,done=false;
    const end=ok=>{if(done)return;done=true;clearTimeout(t);off?drop(off):queueMicrotask(()=>drop(off));if(ok){failed.delete(id);have.add(id)}else failed.add(id);reading=false;emit();pump()},
     t=setTimeout(()=>end(false),ms);
    off=db.collection(`review/${id}/comments`).onSnapshot(c=>{if(done||cached(c))return;got_(id,c);end(true)},e=>{err?.(e);end(false)})};
   const goLive=id=>{const t=setTimeout(()=>{if(!have.has(id)){failed.add(id);emit()}},ms);
    live.set(id,{t,off:db.collection(`review/${id}/comments`).onSnapshot(c=>{got_(id,c);if(!cached(c)){have.add(id);clearTimeout(t);failed.delete(id)}emit()},err)})};
   const markers=()=>{let got=false;const mine=++attempt,t=setTimeout(()=>{if(!got&&mine===attempt){failed.add('*');emit()}},ms);   // an older attempt's timer or error must not undo a Retry that worked
    markerOff=db.collection('review').onSnapshot(s=>{if(!cached(s)){got=true;clearTimeout(t);failed.delete('*')}
     const sent=s.docs.filter(d=>d.data().status==='submitted').sort((a,b)=>(b.data().at??0)-(a.data().at??0)),keep=sent.slice(0,BATCHES);
     for(const [id,l] of live)if(!keep.some(d=>d.id===id)){drop(l.off);clearTimeout(l.t);live.delete(id);failed.delete(id);if(!have.has(id))later.push(id)}   // pushed out of the newest: its rows stay shown
     for(const d of sent){if(seen.has(d.id))continue;seen.add(d.id);if(keep.includes(d))goLive(d.id);else later.push(d.id)}
     pump();emit()},e=>{clearTimeout(t);if(mine!==attempt)return;err?.(e);failed.add('*');emit()})};
   markers();
   return {retry(){const f=[...failed];failed.clear();for(const id of f){if(id==='*'){drop(markerOff);markers()}else if(!later.includes(id))later.push(id)}emit();pump()}}},
  // Sequential and awaited, rows then marker: a throw (or a row's timeout) stops it before the marker. Retrying the same plan rewrites the same docs.
  // The marker's write has no time limit: giving up on it while it may still land would let a retry make a second batch of the same comment.
  async submit({rows,marker}){for(const r of rows)await write(db.doc(r.path).set(r.data));await db.doc(marker.path).set(marker.data)}}};
// What Submit writes for these drafts: {rows: [{path, data}], marker: {path, data}}. The marker names the nodes' tips the whole-diff comments were made on.
const planSubmit=(drafts,author,batch,now)=>({
 rows:drafts.map(({id,...d})=>({path:`review/${batch}/comments/${id}`,data:{...d,batch,author}})),
 marker:{path:`review/${batch}`,data:{status:'submitted',count:drafts.length,author,at:now,tips:Object.fromEntries(drafts.filter(d=>!d.commit).map(d=>[d.node,d.tip]))}}});
