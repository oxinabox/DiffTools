// This tab's own writes, from the click until the db's lists show them. Drafts (comments.js), verdicts (verdicts.js) and read marks (marks.js) share it, so a click never seems undone.
const ACK_MS=3000;
// What acknowledged writes made of a list's rows, until a snapshot agrees: a service may answer a write before it sends the snapshot that has it. A write that took a row away is null.
// same(row, written): whether a snapshot's row is the one written. show(list) is called when the list changes by itself.
// An acknowledgement ends when a snapshot has the write, or after ACK_MS: a snapshot may have come before the answer (so no later one need follow), and then
// what another tab does to the row would be hidden for good. If the list's listener has ended() no snapshot will come, and the acknowledgement stays. shortcut: a service that lags more than ACK_MS behind its answers shows the old row again; raise it then.
// A write that failed may still be in, or land later, and this tab's snapshots hold it while it is out. So failed() keeps showing what was there before (was) until the write is known to be
// in: a confirmed snapshot after the error has the row (done() is called: the error is over), or the last one before it has and the service is one that marks what is pending (then failed()
// says true: there was no error). shortcut: a service that marks nothing is believed ACK_MS after the error.
// snap's p: true (the list holds a write of this page that is still out), null (it is from the cache), false (it holds none), undefined (the service does not say).
// hold: a write that got no answer in time (p, still out) has no outcome: it may land last, whatever is written after it. It is held until p is answered or a confirmed snapshot has the row
// (id undefined: the row is not known, so only the answer counts); the promise returned resolves when it is in, and rejects when it was refused. waits(): whether any is held.
const acks=(same,show,ended=()=>false)=>{const ack=Object.create(null),nth=Object.create(null),lost=Object.create(null);let raw=[],count=0,pend,marks=false,held=[];
 const hit=(d,r)=>r===null?!d:!!d&&same(d,r),at=id=>raw.find(d=>d.id===id),put=(m,id,r)=>r===null?m.delete(id):m.set(id,r);
 // `snap`: the list is a snapshot that just arrived; only such a list can say a write is in (an older one may agree with it by chance: add then delete, or edit and back).
 const merge=snap=>{const m=new Map(raw.map(d=>[d.id,d]));
  for(const [id,r] of Object.entries(ack))if(snap&&hit(m.get(id),r))delete ack[id];else put(m,id,r);
  for(const [id,f] of Object.entries(lost))if(hit(m.get(id),f.row))put(m,id,f.was);
  return [...m.values()]};
 // a row that is missing proves no removal while the write that made it is answered but in no snapshot yet
 const landed=(id,r)=>hit(at(id),r)&&(r!==null||!(id in ack));
 const found=()=>{for(const id in lost){const f=lost[id];if(landed(id,f.row)){delete lost[id];delete ack[id];f.done()}}
  // a later write that is acknowledged shows until a snapshot has it or its time is up: only then is it known which of the two is in last
  for(const h of held)if(h.id&&landed(h.id,h.row)&&!(h.id in ack&&nth[h.id]>h.n)){delete ack[h.id];h.end(true)}};
 const later=f=>setTimeout(()=>{if(f()&&pend!==true&&pend!==null){found();show(merge(false))}},ACK_MS);
 const took=(id,row)=>{delete lost[id];ack[id]=row;const n=nth[id]=++count;show(merge(false));setTimeout(()=>{if(!ended()&&nth[id]===n&&id in ack){delete ack[id];if(pend!==true&&pend!==null)found();show(merge(false))}},ACK_MS)};
 return {raw:()=>raw,now:id=>merge(false).find(d=>d.id===id)??null,took,
  snap(l,p){raw=l;pend=p;marks||=p===true;merge(true);if(p!==true&&p!==null)found();return merge(false)},
  forget:ids=>{ids.forEach(id=>delete ack[id]);show(merge(false))},
  failed(id,row,was,done){if(marks&&pend===false&&landed(id,row)){took(id,row);return true}
   const f=lost[id]={row,was,done};show(merge(false));later(()=>lost[id]===f);return false},
  waits:()=>held.length>0,
  hold:(p,id,row)=>new Promise((yes,no)=>{const h={id,row,n:++count,end(ok,x){if(!held.includes(h))return;held=held.filter(o=>o!==h);ok?yes():no(x);show(merge(false))}};held=[...held,h];
   p.then(()=>{if(held.includes(h)&&id)took(id,row);h.end(true)},x=>h.end(false,x));if(marks&&pend===false)found();later(()=>held.includes(h))})}};
// What to say of a draft's write that ended with the error x (did: what it was to do).
const saidOf=(x,did)=>x.done?`No answer yet from the database: it may or may not ${did}. Submit waits for it; reload the page to check.`:`Could not ${did}: ${x.message}`;
// Clicks that each write one doc: a doc's writes go one at a time, in the order of the clicks, so it ends as the last one asked. Until a click's write has settled, what it asked for
// (`asked`: id -> anything) is what the page shows and what the next click is judged against, not the last acknowledged write. A failed write says so, and what was there before shows again.
// A write held for want of an answer (hold) lets the next one go, but has not settled: `open`, those clicks of a doc, oldest first.
// A republish must not lose a click whose write is still out: the hot snapshot keeps unwritten(), and the new page writes that again once it has the db (take(); keep() may come before or after).
// own: the acks of the list the doc is in, `row` what the write makes of the row `key` in it. An error goes when a later write of the same doc is answered, or the failed one turns out to be in.
const clicks=own=>{const asked=Object.create(null),last=Object.create(null),errs=Object.create(null),open=Object.create(null);let kept=null;
 const calm=id=>{const was=errs[id];delete errs[id];if(was&&S.err===was)set({err:''})},tell=(id,t)=>set({err:errs[id]=t});
 return {asked,
  ask(id,e,what,key,row,write){asked[id]=e;set({});
   // the outcome is known (x: the refusal, or null; said: what a held one's error said). After a refusal the latest click still without an outcome shows, if none was saved since; else what the db
   // holds. A held click that is refused after a later one says nothing.
   const end=(x,said)=>{const o=open[id]??[],l=open[id]=x?o.filter(c=>c!==e):said?o.slice(o.indexOf(e)+1):[];
    if(!x){l.forEach(c=>c.was=row);if(!said||errs[id]===said)calm(id)}
    else if(!said||asked[id]===e){if(own.failed(key,row,e.was,()=>calm(id)))calm(id);else tell(id,saidOf(x,what))}
    if(asked[id]===e){if(l.length)asked[id]=l.at(-1);else delete asked[id];set({})}};
   return last[id]=(last[id]??Promise.resolve()).then(async()=>{e.was=own.now(key);
    try{await write();end(null)}catch(x){if(!x.done)return end(x);
     (open[id]??=[]).push(e);const said=saidOf(x,what);tell(id,said);x.done.then(()=>end(null,said),y=>end(y,said))}})},
  unwritten:pack=>({...kept,...Object.fromEntries(Object.entries(asked).map(([id,e])=>[id,pack(id,e)]))}),
  keep:k=>{kept=k},take:()=>{const k=Object.entries(kept??{});kept=null;return k}}};
