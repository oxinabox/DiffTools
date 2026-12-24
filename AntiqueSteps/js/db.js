// The only file that talks to the artifact database (claude.use("db"), claude.use("user")), so the real service's limits are all visible here.
// It defines functions only (no page, no S), so the node tests can run it against tests/dbstub.js. The real service is untested here.
//   drafts  data/users/<id>/lists/drafts/<draftId>   private to the user (a collection's path has an odd number of segments, hence lists/; the page's owner's agent can still read it: SKILL.md tells it not to)
//   marks   data/users/<id>/lists/marks/<markId>     the same user's read marks (mark.js), written at once and in no batch: they are never sent
//   rows    review/<batch>/comments/<draftId>-<at>  one shared doc per comment, written first (rowIdOf, line.js)
//   rows    review/<batch>/verdicts/<node>     one shared doc per verdict (a verdict is drafted at drafts/v-<node>, {kind: "verdict", ...}), written before the comments
//   marker  review/<batch>                     {status: "submitted", ...}, written last: no marker means the batch is not submitted
// A doc anyone with write access can put there is data, never markup: a row of the wrong shape is ignored, and the page told how many (the second argument of the watchers' callbacks).
// This page's own writes are in its snapshots at once, before they are answered, and go again if they are refused; so a marker in a snapshot does not yet mean submitted (submit, below).
// The newest BATCHES submitted batches are listened to live (a comments and a verdicts collection each), older ones read once (a page may hold 64 subscriptions, and one too many ends another: 28 x 2, the marker list, an older batch's read, the drafts and the marks are 60); a batch whose marker is later deleted stays shown until reload.
const BATCHES=28,FIELDS=['scope','node','commit','subject','tip','path','side','line','text','key','body','author','at','batch'],VFIELDS=['kind','node','verdict','blocking','tips','author','at','batch','sent'],MFIELDS=['node','path','old','new','tips','at'];
const cached=c=>(c.metadata?.fromCache??c.fromCache)===true;   // a snapshot that may be empty or old: the service says so when it is offline
// Whether a snapshot holds a write of this page's own that is still out: true or false, undefined when the service does not say, null for one from the cache, which confirms nothing.
const pending=s=>cached(s)?null:s.metadata?.hasPendingWrites;
// The error's `out` is p, which may still be answered.
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(Object.assign(new Error(what+' did not answer'),{out:p})),ms))]);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// The documented codes that say a write was refused. After any other error (unavailable, an unknown one, none) it may still land.
const REFUSED=['invalid_argument','resource_exhausted','quota_exceeded','revoked','not_granted','capability_disabled','capability_removed','transform_error'];
// A write the service was too busy for, or could not be reached for, is made once more after a short random wait. No other error is: it would only fail again, or is not known to be safe.
// `unavailable` is no refusal: that first attempt may still land, long after the second was answered and over whatever was written since. unsure() says so, before the second is made.
const retried=async(f,unsure)=>{try{return await f()}catch(e){if(e?.code!=='resource_exhausted'&&e?.code!=='unavailable')throw e;if(e.code==='unavailable')unsure?.();await wait(300+Math.random()*500);return f()}};
// The handle the page uses, or null when there is no db capability (not declared, signed out) or it does not answer in `ms`.
// `ms` is how long the db, the user and a comment row's write may take; the marker's write is waited for however long it takes (see submit).
// A comment's record. scope: 'node', 'file' (of the node's diff, or of a commit's) or 'commit', for a comment on the whole of it; a line's has none. subject: the commit's, to know it by once its sha is gone.
const strs=(d,...ks)=>ks.every(k=>typeof d[k]==='string');
const rowOk=d=>strs(d,'node','body','tip','key')&&(d.commit===null||strs(d,'commit'))&&(d.author==null||strs(d,'author'))&&typeof d.at==='number'&&
 (d.scope===undefined?strs(d,'path','text')&&(d.side==='old'||d.side==='new')&&Number.isInteger(d.line):
  d.scope==='node'?d.commit===null:d.scope==='file'?strs(d,'path')&&(d.commit===null||strs(d,'subject')):d.scope==='commit'&&strs(d,'commit','subject'));
// a verdict's record (verdict.js) and, in a shared row, the batch it was sent in and when
const rowV=d=>verdictOk(d)&&typeof d.batch==='string'&&typeof d.sent==='number';
const openDb=async(api,ms=10000,writeMs=2*ms)=>{
 const db=await within(Promise.resolve(api?.use?.('db')),ms,'the database').catch(()=>null);
 if(!db)return null;
 // no user capability, or no id: no private path for the drafts and the read marks, so there is nothing this page can do ({author: null}). One that fails or hangs throws.
 const user=await within(Promise.resolve(api.use('user')),ms,'the user capability');if(!user)return {author:null};
 const [author,can]=await Promise.all([within(Promise.resolve(user.id()),ms,'the user id'),within((async()=>user.can?.('data.write'))(),ms,'').catch(()=>null)]);
 if(!(typeof author==='string'&&author))return {author:null};
 const mine=`data/users/${author}/lists/drafts`,drafts=db.collection(mine),marks=db.collection(`data/users/${author}/lists/marks`),write=(f,unsure)=>retried(()=>within(f(),writeMs,'a database write'),unsure),
  // [rows of the right shape, how many were ignored]; the page keeps that count in its own state, so a save cannot wipe it
  // only the known fields are kept, so a row cannot carry a flag the page reads as its own (draft: true, status: ...)
  // (v: the docs are verdicts, of a shared batch, or of the drafts when v is 'draft'; or read marks, 'mark')
  ids=(docs,v)=>{const all=docs.map(d=>{const x=d.data();return {...Object.fromEntries((v==='mark'?MFIELDS:v?VFIELDS:FIELDS).filter(k=>k in x).map(k=>[k,x[k]])),id:d.id}}),ok=all.filter(v==='mark'?markOk:v==='draft'?verdictOk:v?rowV:rowOk);return [ok,all.length-ok.length]};
 // own: the batch whose marker write is out ({id}, and said(landed) once its answer was an error). recheck and again are watchShared's: ask for the marker list anew, and take the last one again.
 // doubt: the batches whose marker write ended in an error and was not read back. One may still be in our snapshots though it was refused, so it counts only in a list with nothing pending.
 const doubt=new Set();let own=null,recheck=()=>own.said(false),again=()=>{},wrote=()=>{};   // wrote: watchShared's too, submit() hands it the rows it has written
 return {author,canWrite:can!==false,   // false only when the service says this reader may not write; null: it cannot say
  // fn(rows, ignored, answered, pending(s)): `answered` once a snapshot that is not from the cache has come; late() if none has in `ms` (the service gives no error when unreachable)
  watchDrafts:(fn,err,late)=>{let got=false;const t=setTimeout(()=>{if(!got)late?.()},ms);
   // the drafts of comments and of verdicts (kind) share the collection, and so the list
   return drafts.onSnapshot(s=>{if(!cached(s)){got=true;clearTimeout(t)}const vd=s.docs.filter(d=>d.data().kind==='verdict'),[c,cn]=ids(s.docs.filter(d=>!vd.includes(d))),[v,vn]=ids(vd,'draft');fn([...c,...v],cn+vn,got,pending(s))},e=>{clearTimeout(t);err?.(e)})},   // an error ends the listener
  // unsure (of these three and putMark): see retried
  putDraft:(id,data,unsure)=>write(()=>db.doc(`${mine}/${id}`).set(data),unsure),
  editDraft:(id,patch,unsure)=>write(()=>db.doc(`${mine}/${id}`).update(patch),unsure),
  dropDraft:(id,unsure)=>write(()=>db.doc(`${mine}/${id}`).delete(),unsure),
  // fn(rows, ignored, pending(s)), never for a snapshot from the cache. That may be old or, of a collection too large to read whole, a part: it is skipped, and if no confirmed one
  // follows in `ms`, late() says so (the page then shows no marks, rather than files as not viewed). An error ends the listener.
  watchMarks:(fn,err,late)=>{let t=setTimeout(late,ms);
   return marks.onSnapshot(s=>{if(cached(s)){t??=setTimeout(late,ms);return}clearTimeout(t);t=null;fn(...ids(s.docs,'mark'),pending(s))},e=>{clearTimeout(t);err?.(e)})},
  putMark:(id,rec,unsure)=>write(()=>rec?marks.doc(id).set(rec):marks.doc(id).delete(),unsure),
  // Every submitted batch's rows, all together. A doc of `review` is a marker; a batch is read only once its marker says submitted. Rows of a submitted batch
  // never change (the marker is written after them), so the newest BATCHES are listened to live and any older one is read once, one at a time, and let go.
  // Whatever has not had an answer that is not from the cache within `ms` (the marker list, a live batch, an older read) is reported, not taken for empty: the
  // third argument of fn is how many such reads there are, and retry() asks for them again. A live batch pushed out of the newest before its answer is read once.
  // fn(comment rows, rows ignored, reads without an answer, verdict rows, whether any read is still out and within its limit, newestKnown below). A batch is two reads (a unit: "<batch>/comments", "<batch>/verdicts"), each with those limits.
  watchShared(fn,err){const by={},skipped={},have=new Set(),live=new Map(),seen=new Set(),later=[],failed=new Set();let reading=false,markerOff=null,attempt=0,mgot=false;
   const rows=k=>Object.entries(by).filter(([u])=>u.endsWith('/'+k)).flatMap(([,r])=>r),batchOf=u=>u.slice(0,u.indexOf('/')),KINDS=['comments','verdicts'];
   const waiting=()=>!mgot&&!failed.has('*')||reading||later.length>0||[...live.keys()].some(u=>!have.has(u)&&!failed.has(u)),
    emit=()=>fn(shown('comments'),Object.values(skipped).reduce((a,b)=>a+b,0),failed.size,shown('verdicts'),waiting(),newestKnown()),got_=(u,c)=>{[by[u],skipped[u]]=ids(c.docs,u.endsWith('/verdicts')?'shared':undefined)},drop=off=>typeof off==='function'&&off();
   const pump=()=>{if(reading||!later.length)return;reading=true;const id=later.shift();let off,done=false;
    const end=ok=>{if(done)return;done=true;clearTimeout(t);off?drop(off):queueMicrotask(()=>drop(off));if(ok){failed.delete(id);have.add(id)}else failed.add(id);reading=false;emit();pump()},
     t=setTimeout(()=>end(false),ms);
    off=db.collection(`review/${id}`).onSnapshot(c=>{if(done||cached(c))return;got_(id,c);end(true)},e=>{err?.(e);end(false)})};
   const goLive=id=>{const t=setTimeout(()=>{if(!have.has(id)){failed.add(id);emit()}},ms);
    live.set(id,{t,off:db.collection(`review/${id}`).onSnapshot(c=>{got_(id,c);if(!cached(c)){have.add(id);clearTimeout(t);failed.delete(id)}emit()},err)})};
   const markers=()=>{let got=mgot=false;const mine=++attempt,t=setTimeout(()=>{if(!got&&mine===attempt){failed.add('*');emit()}},ms);   // an older attempt's timer or error must not undo a Retry that worked
    const take=s=>{again=()=>take(s);if(!cached(s)){got=mgot=true;clearTimeout(t);failed.delete('*');judge(s)}
     const sent=s.docs.filter(d=>d.data().status==='submitted'&&(seen.has(d.id)||d.id!==own?.id&&(!doubt.has(d.id)||s.metadata?.hasPendingWrites===false))).sort((a,b)=>(b.data().at??0)-(a.data().at??0)),keep=sent.slice(0,BATCHES);
     for(const [id,l] of live)if(!keep.some(d=>d.id===batchOf(id))){drop(l.off);clearTimeout(l.t);live.delete(id);failed.delete(id);if(!have.has(id))later.push(id)}   // pushed out of the newest: its rows stay shown
     for(const d of sent){if(seen.has(d.id))continue;seen.add(d.id);for(const k of KINDS)if(keep.includes(d))goLive(d.id+'/'+k);else later.push(d.id+'/'+k)}
     pump();emit()};
    markerOff=db.collection('review').onSnapshot(take,e=>{clearTimeout(t);if(mine!==attempt)return;err?.(e);failed.add('*');emit()})};
   // Whether every submitted verdict has been read, so a new one can be ordered above the newest, and a leftover draft that was already sent is known for sent (unsent):
   // the marker list and every batch's verdicts, old ones too (this tab knows what it sent itself). 'ok', 'wait', or 'failed' when a read got no answer in time.
   const newestKnown=()=>{if(failed.has('*'))return 'failed';if(!mgot)return 'wait';const out=[...seen].map(id=>id+'/verdicts').filter(u=>!have.has(u)&&!(u in sent_));return !out.length?'ok':out.some(u=>failed.has(u))?'failed':'wait'};
   // Asked after the error of our own marker's write: did it land? A list without the marker says no. One with it says yes only if nothing is pending: a refused write can stay
   // in our snapshots for a while, so any other list (or a service that never sends hasPendingWrites) says nothing, and the next one is waited for.
   const judge=s=>{if(!own?.said)return;const here=s.docs.some(d=>d.id===own.id&&d.data().status==='submitted');if(!here||s.metadata?.hasPendingWrites===false)own.said(here)};
   // What this tab submitted is shown from what was written until a snapshot of the shared rows holds it, so nothing vanishes in between (a node with no verdict, a line
   // with no comment); past the limit the unit counts as a read without an answer. unit -> {rows, t}: the same batch submitted again replaces its entries.
   const sent_={},shown=k=>{const got=rows(k);for(const [u,p] of Object.entries(sent_)){if(!u.endsWith('/'+k))continue;p.rows=p.rows.filter(x=>!got.some(r=>r.batch===x.batch&&r.id===x.id));if(!p.rows.length){clearTimeout(p.t);delete sent_[u]}}
    return [...got,...Object.entries(sent_).filter(([u])=>u.endsWith('/'+k)).flatMap(([,p])=>p.rows)]};
   wrote=all=>{for(const k of KINDS){const mine=all.map(r=>[r.path.split('/'),r.data]).filter(([p])=>p[2]===k).map(([p,d])=>({...d,id:p[3]}));if(!mine.length)continue;const u=mine[0].batch+'/'+k;clearTimeout(sent_[u]?.t);
    sent_[u]={rows:mine,t:setTimeout(()=>{failed.add(u);emit()},ms)}}emit()};
   recheck=()=>{drop(markerOff);markers()};   // a new listener, so that no snapshot from before the error is taken for the answer
   markers();
   return {retry(){const f=[...failed];failed.clear();for(const id of f){if(id==='*'){drop(markerOff);markers()}else if(!later.includes(id))later.push(id)}emit();pump()}}},
  // Sequential and awaited, rows then marker: a throw (or a row's timeout) stops it before the marker. Retrying the same plan rewrites the same docs, and so does a first attempt that lands late.
  // The marker's write has no time limit: giving up on it while it may still land would let a retry make a second batch of the same comment.
  // Resolves once the marker is in: true when its write was answered, the only proof good enough to delete the drafts on; false when the answer was an error but a list says it landed
  // (judge). Until then our own marker, which our snapshots hold from the start, is not taken for a submitted batch.
  async submit({rows,marker}){for(const r of rows)await write(()=>db.doc(r.path).set(r.data));
   const id=marker.path.split('/')[1];let answered=true;own={id};
   try{await retried(()=>db.doc(marker.path).set(marker.data))}
   catch(e){answered=false;const landed=new Promise(said=>{own={id,said}});recheck();if(!await within(landed,ms,'').catch(()=>false)){doubt.add(id);throw e}}
   finally{own=null}
   doubt.delete(id);wrote(rows);again();return answered}}};
// What Submit writes for these drafts: {rows: [{path, data}], marker: {path, data}}. The marker names the nodes' tips the whole-diff comments were made on.
// The verdicts go first, then the comments, then the marker; `count` is the comment rows, `verdicts` the verdict rows (a reader that finds fewer has a half-written batch).
const planSubmit=(drafts,author,batch,now)=>{const vs=drafts.filter(d=>d.kind==='verdict'),cs=drafts.filter(d=>d.kind!=='verdict');return {
 rows:[...vs.map(({id,kind,...d})=>({path:`review/${batch}/verdicts/${d.node}`,data:{...d,author,batch,sent:now}})),...cs.map(({id,...d})=>({path:`review/${batch}/comments/${rowIdOf({id,...d})}`,data:{...d,batch,author}}))],
 marker:{path:`review/${batch}`,data:{status:'submitted',count:cs.length,verdicts:vs.length,author,at:now,tips:Object.fromEntries(cs.filter(d=>!d.commit).map(d=>[d.node,d.tip]))}}}};
