// The only file that talks to the artifact database (claude.use("db"), claude.use("user")), so the real service's limits are all visible here.
// It defines functions only (no page, no S), so the node tests can run it against tests/dbstub.js. The real service is untested here.
//   drafts  data/users/<id>/lists/drafts/<draftId>   private to the user (a collection's path has an odd number of segments, hence lists/; the page's owner's agent can still read it: SKILL.md tells it not to)
//   rows    review/<batch>/comments/<draftId>-<at>  one shared doc per comment, written first (rowIdOf, line.js)
//   rows    review/<batch>/verdicts/<node>     one shared doc per verdict (a verdict is drafted at drafts/v-<node>, {kind: "verdict", ...}), written before the comments
//   marker  review/<batch>                     {status: "submitted", ...}, written last: no marker means the batch is not submitted
// A doc anyone with write access can put there is data, never markup: a row of the wrong shape is ignored, and the page told how many (the second argument of the watchers' callbacks).
// This page's own writes are in its snapshots at once, before they are answered, and go again if they are refused; so a marker in a snapshot does not yet mean submitted (submit, below).
// The newest 30 submitted batches are listened to live (a comments and a verdicts collection each), older ones read once (a page may hold 64 subscriptions); a batch whose marker is later deleted stays shown until reload.
const BATCHES=30,FIELDS=['node','commit','tip','path','side','line','text','key','body','author','at','batch'],VFIELDS=['kind','node','verdict','blocking','tips','author','at','batch','sent'];
const cached=c=>(c.metadata?.fromCache??c.fromCache)===true;   // a snapshot that may be empty or old: the service says so when it is offline
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what+' did not answer')),ms))]);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// A write the service was too busy for, or could not be reached for, is made once more after a short random wait. No other error is: it would only fail again, or is not known to be safe.
const retried=async f=>{try{return await f()}catch(e){if(e?.code!=='resource_exhausted'&&e?.code!=='unavailable')throw e;await wait(300+Math.random()*500);return f()}};
// The handle the page uses, or null when there is no db capability (not declared, signed out) or it does not answer in `ms`.
// `ms` is how long the db, the user and a comment row's write may take; the marker's write is waited for however long it takes (see submit).
const rowOk=d=>['node','path','text','body','tip','key'].every(k=>typeof d[k]==='string')&&(d.commit===null||typeof d.commit==='string')&&(d.side==='old'||d.side==='new')&&
 Number.isInteger(d.line)&&(d.author==null||typeof d.author==='string')&&typeof d.at==='number';
// a verdict's record (verdict.js) and, in a shared row, the batch it was sent in and when
const rowV=d=>verdictOk(d)&&typeof d.batch==='string'&&typeof d.sent==='number';
const openDb=async(api,ms=10000,writeMs=2*ms)=>{
 const db=await within(Promise.resolve(api?.use?.('db')),ms,'the database').catch(()=>null);
 if(!db)return null;
 // no user capability, or no id: no private path for the drafts, so there is nothing this page can do ({author: null}). One that fails or hangs throws.
 const user=await within(Promise.resolve(api.use('user')),ms,'the user capability');if(!user)return {author:null};
 const [author,can]=await Promise.all([within(Promise.resolve(user.id()),ms,'the user id'),within((async()=>user.can?.('data.write'))(),ms,'').catch(()=>null)]);
 if(!(typeof author==='string'&&author))return {author:null};
 const mine=`data/users/${author}/lists/drafts`,drafts=db.collection(mine),write=f=>retried(()=>within(f(),writeMs,'a database write')),
  // [rows of the right shape, how many were ignored]; the page keeps that count in its own state, so a save cannot wipe it
  // only the known fields are kept, so a row cannot carry a flag the page reads as its own (draft: true, status: ...)
  // (v: the docs are verdicts, of a shared batch, or of the drafts when v is 'draft')
  ids=(docs,v)=>{const all=docs.map(d=>{const x=d.data();return {...Object.fromEntries((v?VFIELDS:FIELDS).filter(k=>k in x).map(k=>[k,x[k]])),id:d.id}}),ok=all.filter(v==='draft'?verdictOk:v?rowV:rowOk);return [ok,all.length-ok.length]};
 // own: the batch whose marker write is out ({id, said(landed)}). recheck and again are watchShared's: ask for the marker list anew, and take the last one again.
 let own=null,recheck=()=>own.said(false),again=()=>{},wrote=()=>{};   // wrote: watchShared's too, submit() hands it the rows it has written
 return {author,canWrite:can!==false,   // false only when the service says this reader may not write; null: it cannot say
  // fn(rows, ignored, answered): `answered` once a snapshot that is not from the cache has come; late() if none has in `ms` (the service gives no error when unreachable)
  watchDrafts:(fn,err,late)=>{let got=false;const t=setTimeout(()=>{if(!got)late?.()},ms);
   // the drafts of comments and of verdicts (kind) share the collection, and so the list
   return drafts.onSnapshot(s=>{if(!cached(s)){got=true;clearTimeout(t)}const vd=s.docs.filter(d=>d.data().kind==='verdict'),[c,cn]=ids(s.docs.filter(d=>!vd.includes(d))),[v,vn]=ids(vd,'draft');fn([...c,...v],cn+vn,got)},e=>{clearTimeout(t);err?.(e)})},   // an error ends the listener
  putDraft:(id,data)=>write(()=>db.doc(`${mine}/${id}`).set(data)),
  editDraft:(id,patch)=>write(()=>db.doc(`${mine}/${id}`).update(patch)),
  dropDraft:id=>write(()=>db.doc(`${mine}/${id}`).delete()),
  // Every submitted batch's rows, all together. A doc of `review` is a marker; a batch is read only once its marker says submitted. Rows of a submitted batch
  // never change (the marker is written after them), so the newest BATCHES are listened to live and any older one is read once, one at a time, and let go.
  // Whatever has not had an answer that is not from the cache within `ms` (the marker list, a live batch, an older read) is reported, not taken for empty: the
  // third argument of fn is how many such reads there are, and retry() asks for them again. A live batch pushed out of the newest before its answer is read once.
  // fn(comment rows, rows ignored, reads without an answer, verdict rows, whether any read is still out and within its limit, newestKnown below). A batch is two reads (a unit: "<batch>/comments", "<batch>/verdicts"), each with those limits.
  watchShared(fn,err){const by={},skipped={},have=new Set(),live=new Map(),seen=new Set(),later=[],failed=new Set();let reading=false,markerOff=null,attempt=0,mgot=false;
   const rows=k=>Object.entries(by).filter(([u])=>u.endsWith('/'+k)).flatMap(([,r])=>r),batchOf=u=>u.slice(0,u.indexOf('/')),KINDS=['comments','verdicts'];
   const waiting=()=>!mgot&&!failed.has('*')||reading||later.length>0||[...live.keys()].some(u=>!have.has(u)&&!failed.has(u)),
    emit=()=>fn(rows('comments'),Object.values(skipped).reduce((a,b)=>a+b,0),failed.size,verdicts(),waiting(),newestKnown()),got_=(u,c)=>{[by[u],skipped[u]]=ids(c.docs,u.endsWith('/verdicts')?'shared':undefined)},drop=off=>typeof off==='function'&&off();
   const pump=()=>{if(reading||!later.length)return;reading=true;const id=later.shift();let off,done=false;
    const end=ok=>{if(done)return;done=true;clearTimeout(t);off?drop(off):queueMicrotask(()=>drop(off));if(ok){failed.delete(id);have.add(id)}else failed.add(id);reading=false;emit();pump()},
     t=setTimeout(()=>end(false),ms);
    off=db.collection(`review/${id}`).onSnapshot(c=>{if(done||cached(c))return;got_(id,c);end(true)},e=>{err?.(e);end(false)})};
   const goLive=id=>{const t=setTimeout(()=>{if(!have.has(id)){failed.add(id);emit()}},ms);
    live.set(id,{t,off:db.collection(`review/${id}`).onSnapshot(c=>{got_(id,c);if(!cached(c)){have.add(id);clearTimeout(t);failed.delete(id)}emit()},err)})};
   const markers=()=>{let got=mgot=false;const mine=++attempt,t=setTimeout(()=>{if(!got&&mine===attempt){failed.add('*');emit()}},ms);   // an older attempt's timer or error must not undo a Retry that worked
    const take=s=>{again=()=>take(s);if(!cached(s)){got=mgot=true;clearTimeout(t);failed.delete('*');judge(s)}
     const sent=s.docs.filter(d=>d.data().status==='submitted'&&(d.id!==own?.id||seen.has(d.id))).sort((a,b)=>(b.data().at??0)-(a.data().at??0)),keep=sent.slice(0,BATCHES);
     for(const [id,l] of live)if(!keep.some(d=>d.id===batchOf(id))){drop(l.off);clearTimeout(l.t);live.delete(id);failed.delete(id);if(!have.has(id))later.push(id)}   // pushed out of the newest: its rows stay shown
     for(const d of sent){if(seen.has(d.id))continue;seen.add(d.id);for(const k of KINDS)if(keep.includes(d))goLive(d.id+'/'+k);else later.push(d.id+'/'+k)}
     pump();emit()};
    markerOff=db.collection('review').onSnapshot(take,e=>{clearTimeout(t);if(mine!==attempt)return;err?.(e);failed.add('*');emit()})};
   // Whether every submitted verdict that could be the newest has been read, so a new one can be ordered above it: the marker list and the live batches' verdicts (older
   // batches are older by their markers, and this tab knows what it sent itself). 'ok', 'wait', or 'failed' when a read got no answer in time.
   const newestKnown=()=>{if(failed.has('*'))return 'failed';if(!mgot)return 'wait';const out=[...live.keys()].filter(u=>u.endsWith('/verdicts')&&!have.has(u)&&!(u in sent_));return !out.length?'ok':out.some(u=>failed.has(u))?'failed':'wait'};
   // What a list of markers says of our own marker write. Asked for after the write's error, it says whether the write landed. Before any answer it is proof only if the same marker
   // was marked pending and no longer is: a service that never sends hasPendingWrites, or always false, proves nothing.
   const judge=s=>{if(!own)return;const here=s.docs.some(d=>d.id===own.id&&d.data().status==='submitted'),p=s.metadata?.hasPendingWrites;
    if(own.refused){if(!here||p!==true)own.said(here)}   // still marked pending: a refused write not yet taken out of our snapshots, so the next one tells
    else if(here&&p===true)own.pending=true;else if(here&&p===false&&own.pending)own.said(true)};
   // The verdicts this tab submitted are shown from what was written until a snapshot of the shared rows holds them, so there is no gap with no verdict; past
   // the limit the batch counts as a read without an answer. "<batch>/verdicts" -> {rows, t}: the same batch submitted again replaces its entry.
   const sent_={},verdicts=()=>{const got=rows('verdicts');for(const [u,p] of Object.entries(sent_)){p.rows=p.rows.filter(x=>!got.some(r=>r.batch===x.batch&&r.node===x.node));if(!p.rows.length){clearTimeout(p.t);delete sent_[u]}}
    return [...got,...Object.values(sent_).flatMap(p=>p.rows)]};
   wrote=all=>{const v=all.filter(r=>r.path.split('/')[2]==='verdicts').map(r=>r.data);if(!v.length)return;const u=v[0].batch+'/verdicts';clearTimeout(sent_[u]?.t);
    sent_[u]={rows:v,t:setTimeout(()=>{failed.add(u);emit()},ms)};emit()};
   recheck=()=>{drop(markerOff);markers()};   // a new listener, so that no snapshot from before the error is taken for the answer
   markers();
   return {retry(){const f=[...failed];failed.clear();for(const id of f){if(id==='*'){drop(markerOff);markers()}else if(!later.includes(id))later.push(id)}emit();pump()}}},
  // Whether a batch's marker is there, from one snapshot of the markers that is not from the cache (the call watchShared lives on).
  landed:id=>{let off;return within(new Promise((ok,no)=>{off=db.collection('review').onSnapshot(s=>{if(!cached(s))ok(s.docs.some(d=>d.id===id&&d.data().status==='submitted'))},no)}),ms,'the database').finally(()=>typeof off==='function'&&off())},
  // Sequential and awaited, rows then marker: a throw (or a row's timeout) stops it before the marker. Retrying the same plan rewrites the same docs.
  // The marker's write has no time limit: giving up on it while it may still land would let a retry make a second batch of the same comment.
  // Resolves once the marker is known to be in: its write was answered, or a snapshot shows it confirmed (an answer can be lost although the write landed). Until then our
  // own marker, which our snapshots hold from the start, is not taken for a submitted batch.
  // Gives true when the write was answered, which is the only proof good enough to delete the drafts on; false when only a snapshot says so (its answer is given `ms` more to come).
  // late(): the marker's write has had no answer for `writeMs`.
  // `there`: this plan's marker landed already, so nothing is written again, only shown.
  async submit({rows,marker},late,there){if(there){wrote(rows);return false}for(const r of rows)await write(()=>db.doc(r.path).set(r.data));
   const id=marker.path.split('/')[1],told=refused=>new Promise(said=>{own={id,said,refused}}),shown=told(false),t=setTimeout(()=>late?.(),writeMs),
    put=retried(()=>db.doc(marker.path).set(marker.data)).then(()=>true);let answered=false;
   try{answered=await Promise.race([put,shown.then(()=>within(put,ms,'').catch(()=>false))])}
   catch(e){const back=told(true);recheck();if(!await within(back,ms,'').catch(()=>false))throw e}
   finally{clearTimeout(t);own=null}
   wrote(rows);again();return answered}}};
// What Submit writes for these drafts: {rows: [{path, data}], marker: {path, data}}. The marker names the nodes' tips the whole-diff comments were made on.
// The verdicts go first, then the comments, then the marker; `count` is the comment rows, `verdicts` the verdict rows (a reader that finds fewer has a half-written batch).
const planSubmit=(drafts,author,batch,now)=>{const vs=drafts.filter(d=>d.kind==='verdict'),cs=drafts.filter(d=>d.kind!=='verdict');return {
 rows:[...vs.map(({id,kind,...d})=>({path:`review/${batch}/verdicts/${d.node}`,data:{...d,author,batch,sent:now}})),...cs.map(({id,...d})=>({path:`review/${batch}/comments/${rowIdOf({id,...d})}`,data:{...d,batch,author}}))],
 marker:{path:`review/${batch}`,data:{status:'submitted',count:cs.length,verdicts:vs.length,author,at:now,tips:Object.fromEntries(cs.filter(d=>!d.commit).map(d=>[d.node,d.tip]))}}}};
