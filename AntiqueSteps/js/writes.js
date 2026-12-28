// This tab's own writes, from the click until the db's lists show them. Drafts (comments.js), verdicts (verdicts.js) and read marks (marks.js) share it, so a click never seems undone.
const ACK_MS=3000;
// What acknowledged writes made of a list's rows, until a snapshot agrees: a service may answer a write before it sends the snapshot that has it. A write that took a row away is null.
// same(row, written): whether a snapshot's row is the one written. show(list) is called when the list changes by itself.
// An acknowledgement ends when a snapshot has the write, or after ACK_MS: a snapshot may have come before the answer (so no later one need follow), and then
// what another tab does to the row would be hidden for good. If the list's listener has ended() no snapshot will come, and the acknowledgement stays. shortcut: a service that lags more than ACK_MS behind its answers shows the old row again; raise it then.
// A write that failed may still be in, or land later, and this tab's snapshots hold it while it is out. So failed() keeps showing what was there before (was) until the write is known to be
// in: a confirmed snapshot after the error has the row (done() is called: the error is over), or the last one before it has and the service is one that marks what is pending (then failed()
// says true: there was no error). shortcut: a service that marks nothing is believed ACK_MS after the error.
// snap's p: true (the list holds a write of this page that is still out), null (it is from the cache), false (it holds none), undefined (the service does not say). confirmed(): whether the last list is one that says what the db has.
// hold: a write that got no answer in time (p, still out) has no outcome: it may land last, whatever is written after it. It is held until p is answered or a confirmed snapshot has the row
// (id undefined: the row is not known, so only the answer counts); the promise returned rejects when it was refused, and resolves when it is in: if that was after a later write of the
// row was acknowledged, to whether the row is still this tab's. If so the caller (again: it does) writes the later one again. Without `again` such a write stays held: what the db has is not what
// was asked last. waits(id): whether any (of that row) is held, but for the quiet ones: those Submit need not wait for. No p: the write ended in an error, so only a snapshot can say that it is in after all.
// quiet 'first': the first of two attempts (db.js, retried). The second makes the same row, so seeing that row says nothing of the first until a later write has replaced it: not while the last
// write known to be in made the same row, nor while the later one is answered but in no snapshot yet.
// making: a click's write is out. Until it is answered, a snapshot with the row it makes says nothing of a held write that makes the same one (a discard, then a second discard): that one may still
// land, after a later click. Once it is answered such a held write is a quiet one: the db has what both asked for.
// over: a confirmed snapshot had a row that is not one of `mine`, so another tab has written since, and what that tab does next (submits it: the row goes) looks like a held delete that lands. From
// then on nothing is written again for that delete. (A held write of a row is known by its row when it lands, whoever wrote since.) mine: this tab's rows (ours: from the click on, a snapshot can come before the answer) and the one that was there when a write was held:
// a delete may be out while the row it is to remove still shows, whoever wrote that.
const acks=(same,show,ended=()=>false)=>{const ack=Object.create(null),nth=Object.create(null),lost=Object.create(null),top=Object.create(null),mine=Object.create(null),sure=Object.create(null),out=Object.create(null);let raw=[],count=0,pend,marks=false,held=[];
 const hit=(d,r)=>r===null?!d:!!d&&same(d,r),at=id=>raw.find(d=>d.id===id),put=(m,id,r)=>r===null?m.delete(id):m.set(id,r);
 // `snap`: the list is a snapshot that just arrived; only such a list can say a write is in (an older one may agree with it by chance: add then delete, or edit and back).
 const merge=snap=>{const m=new Map(raw.map(d=>[d.id,d]));
  for(const [id,r] of Object.entries(ack))if(snap&&hit(m.get(id),r))delete ack[id];else put(m,id,r);
  for(const [id,f] of Object.entries(lost))if(hit(m.get(id),f.row))put(m,id,f.was);
  // a snapshot holds this tab's writes that are still out: one with a later write acknowledged since is not what was asked last
  for(const h of held)if(newer(h)&&!h.last&&!h.over&&hit(m.get(h.id),h.row))put(m,h.id,top[h.id]);
  return [...m.values()]};
 // a row that is missing proves no removal while the write that made it is answered but in no snapshot yet
 const landed=(id,r)=>hit(at(id),r)&&(r!==null||!(id in ack));
 const newer=h=>nth[h.id]>h.n;   // whether a write made after h is acknowledged (nth: by the order of the writes, not of their answers)
 const found=()=>{for(const id in lost){const f=lost[id];if(landed(id,f.row)){delete lost[id];delete ack[id];f.done()}}
  for(const h of held)if(h.id&&!landed(h.id,h.row))h.seen=false;else if(h.id&&!h.seen&&!(h.id in out&&hit(out[h.id],h.row))&&!(h.quiet&&(h.id in top&&hit(top[h.id],h.row)||h.quiet==='first'&&(!newer(h)||h.id in ack)))){if(!newer(h)){delete ack[h.id];top[h.id]=h.row;nth[h.id]=h.n}
   // one landing ends one of two attempts: the other counts once the row has been another one. One that is over does nothing with it, so it leaves it to the next
   if(!h.over)held.forEach(o=>{if(o.id===h.id&&hit(o.row,h.row))o.seen=true});h.end(true)}};
 const ours=(id,r)=>{if(r)(mine[id]??=[]).push(r)};
 // a confirmed snapshot came; sure: the last row of each doc in one
 const others=()=>{for(const h of held){const r=h.row===null&&at(h.id);if(r&&!mine[h.id]?.some(m=>same(r,m)))h.over=true}raw.forEach(d=>sure[d.id]=d)};
 const later=f=>setTimeout(()=>{if(f()&&pend!==true&&pend!==null){found();show(merge(false))}},ACK_MS);
 const took=(id,row,n=++count)=>{delete lost[id];ack[id]=top[id]=row;nth[id]=n;held.forEach(h=>{if(h.id===id&&newer(h)&&hit(row,h.row))h.quiet||=true});show(merge(false));setTimeout(()=>{if(!ended()&&nth[id]===n&&id in ack){delete ack[id];if(pend!==true&&pend!==null)found();show(merge(false))}},ACK_MS)};
 return {ours,making:async(id,row,write)=>{out[id]=row;try{return await write()}finally{delete out[id]}},raw:()=>raw,last:id=>top[id],now:id=>merge(false).find(d=>d.id===id)??null,took,
  snap(l,p){raw=l;pend=p;marks||=p===true;const sent=p!==true&&p!==null;if(sent)others();merge(true);if(sent)found();return merge(false)},
  forget:ids=>{ids.forEach(id=>delete ack[id]);show(merge(false))},
  failed(id,row,was,done){if(marks&&pend===false&&landed(id,row)){took(id,row);return true}
   const f=lost[id]={row,was,done};show(merge(false));later(()=>lost[id]===f);return false},
  waits:id=>held.some(h=>!h.quiet&&(id===undefined||h.id===id)),confirmed:()=>pend!==true&&pend!==null,unknown:id=>held.some(h=>h.id===id),   // unknown: whether a write of this doc may still land
  hold:(p,id,row,again,quiet)=>new Promise((yes,no)=>{const h={id,row,again,quiet,n:++count,end(ok,x){if(!held.includes(h))return;if(ok&&newer(h)&&!again){h.last=true;return show(merge(false))}
    const late=newer(h)?!h.over&&!!(h.row||top[id])&&(hit(at(id),top[id])||held.some(o=>o.id===id&&hit(at(id),o.row))):undefined;held=held.filter(o=>o!==h);ok?yes(late):no(x);show(merge(false))}};ours(id,row);ours(id,sure[id]);held=[...held,h];
   p?.then(()=>{if(held.includes(h)&&id&&!newer(h))took(id,row,h.n);h.end(true)},x=>h.end(false,x));if(marks&&pend===false)found();later(()=>held.includes(h))})}};
// What to say of a draft's write that ended with the error x (did: what it was to do).
const saidOf=(x,did)=>x.done?`No answer yet from the database: it may or may not ${did}. Submit waits for it; reload the page to check.`:`Could not ${did}: ${x.message}`;
// Clicks that each write one doc: a doc's writes go one at a time, in the order of the clicks, so it ends as the last one asked. Until a click's write has settled, what it asked for
// (`asked`: id -> anything) is what the page shows and what the next click is judged against, not the last acknowledged write. A failed write says so, and what was there before shows again.
// A write held for want of an answer (hold) lets the next one go, but has not settled: `open`, those clicks of a doc, oldest first.
// A republish must not lose a click whose write is still out: the hot snapshot keeps unwritten(), and the new page writes that again once it has the db (take(); keep() may come before or after).
// own: the acks of the list the doc is in, `row` what the write makes of the row `key` in it. An error goes when a later write of the same doc is answered, or the failed one turns out to be in.
// redo(id, e): makes the click e again. The reader's last click wins: a held write that lands after a later click was saved is written over with that one, once for each such write.
// So is one that ended in an error which does not say it was refused (doubt; write() gets it as unsure, for a first attempt), but nothing waits for it. shortcut: if that one took the doc away, another tab's removal of the later click's row looks the same, and is undone once.
const clicks=(own,redo)=>{const asked=Object.create(null),saved=Object.create(null),last=Object.create(null),errs=Object.create(null),open=Object.create(null);let kept=null;
 const calm=id=>{const was=errs[id];delete errs[id];if(was&&S.err===was)set({err:''})},tell=(id,t)=>set({err:errs[id]=t});
 // e's write is in (late: hold's answer)
 const settled=(id,e,late)=>{if(late===undefined)saved[id]=e;else if(late)last[id].then(()=>{if(!(id in asked))redo(id,saved[id])})};   // a mark's write without an answer (within, db.js) is in doubt too: no Submit waits for it
 const doubt=(id,e,key,row,x)=>{if(!REFUSED.includes(x?.code))own.hold(x?.out,key,row,true,x?true:'first').then(late=>settled(id,e,late),()=>{})};
 return {asked,
  // Submit's own delete of a doc: in the line of its clicks, but not shown, and a failure is not told. Rejects as the write does.
  drop(id,e,key,write){const p=(last[id]??Promise.resolve()).then(()=>own.making(key,null,async()=>{await write(()=>doubt(id,e,key,null));own.took(key,null);own.forget([key])})).then(()=>{saved[id]=e},x=>{doubt(id,e,key,null,x);throw x});last[id]=p.catch(()=>{});return p},
  ask(id,e,what,key,row,write){asked[id]=e;own.ours(key,row);set({});
   // the outcome is known (x: the refusal, or null; said: what a held one's error said). After a refusal the latest click still without an outcome shows, if none was saved since; else what the db
   // holds. A held click that is refused after a later one says nothing.
   const end=(x,said,late)=>{if(!x)settled(id,e,late);if(late)return;
    const o=open[id]??[],l=open[id]=x?o.filter(c=>c!==e):said?o.slice(o.indexOf(e)+1):[];
    if(!x){l.forEach(c=>c.was=row);if(!said||errs[id]===said)calm(id)}
    else if(!said||asked[id]===e){if(own.failed(key,row,e.was,()=>calm(id))){saved[id]=e;calm(id)}else{doubt(id,e,key,row,x);tell(id,saidOf(x,what))}}
    if(asked[id]===e){if(l.length)asked[id]=l.at(-1);else delete asked[id];set({})}};
   return last[id]=(last[id]??Promise.resolve()).then(async()=>{e.was=own.now(key);
    try{await own.making(key,row,()=>write(()=>doubt(id,e,key,row)));end(null)}catch(x){if(!x.done)return end(x);
     (open[id]??=[]).push(e);const said=saidOf(x,what);tell(id,said);x.done.then(late=>end(null,said,late),y=>end(y,said))}})},
  unwritten:pack=>({...kept,...Object.fromEntries(Object.entries(asked).map(([id,e])=>[id,pack(id,e)]))}),
  keep:k=>{kept=k},take:()=>{const k=Object.entries(kept??{});kept=null;return k}}};
