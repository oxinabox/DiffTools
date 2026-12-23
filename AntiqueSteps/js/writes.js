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
const acks=(same,show,ended=()=>false)=>{const ack=Object.create(null),nth=Object.create(null),lost=Object.create(null);let raw=[],count=0,pend,marks=false;
 const hit=(d,r)=>r===null?!d:!!d&&same(d,r),at=id=>raw.find(d=>d.id===id),put=(m,id,r)=>r===null?m.delete(id):m.set(id,r);
 // `snap`: the list is a snapshot that just arrived; only such a list can say a write is in (an older one may agree with it by chance: add then delete, or edit and back).
 const merge=snap=>{const m=new Map(raw.map(d=>[d.id,d]));
  for(const [id,r] of Object.entries(ack))if(snap&&hit(m.get(id),r))delete ack[id];else put(m,id,r);
  for(const [id,f] of Object.entries(lost))if(hit(m.get(id),f.row))put(m,id,f.was);
  return [...m.values()]};
 // a row that is missing proves no removal while the write that made it is answered but in no snapshot yet
 const landed=(id,r)=>hit(at(id),r)&&(r!==null||!(id in ack));
 const found=ids=>{for(const id of ids){const f=lost[id];if(f&&landed(id,f.row)){delete lost[id];delete ack[id];f.done()}}};
 const took=(id,row)=>{delete lost[id];ack[id]=row;const n=nth[id]=++count;show(merge(false));setTimeout(()=>{if(!ended()&&nth[id]===n&&id in ack){delete ack[id];show(merge(false))}},ACK_MS)};
 return {raw:()=>raw,now:id=>merge(false).find(d=>d.id===id)??null,took,
  snap(l,p){raw=l;pend=p;marks||=p===true;merge(true);if(p!==true&&p!==null)found(Object.keys(lost));return merge(false)},
  forget:ids=>{ids.forEach(id=>delete ack[id]);show(merge(false))},
  failed(id,row,was,done){if(marks&&pend===false&&landed(id,row)){took(id,row);return true}
   const f=lost[id]={row,was,done};show(merge(false));setTimeout(()=>{if(lost[id]===f&&pend!==true&&pend!==null){found([id]);show(merge(false))}},ACK_MS);return false}}};
// Clicks that each write one doc: a doc's writes go one at a time, in the order of the clicks, so it ends as the last one asked. Until a click's write has settled, what it asked for
// (`asked`: id -> anything) is what the page shows and what the next click is judged against, not the last acknowledged write. A failed write says so, and what was there before shows again.
// A republish must not lose a click whose write is still out: the hot snapshot keeps unwritten(), and the new page writes that again once it has the db (take(); keep() may come before or after).
// own: the acks of the list the doc is in, `row` what the write makes of the row `key` in it. An error goes when a later write of the same doc is answered, or the failed one turns out to be in.
// shortcut: a write given up on (db.js: no answer in 20 s) may still land after the next one to its doc. Waiting for it would block the doc for as long as the service hangs.
// out: id -> the writes given up on that are still out: what the db ends with is not known until each is answered, or a later write of the doc is, or a snapshot has the last one.
const clicks=own=>{const out=Object.create(null),asked=Object.create(null),last=Object.create(null),errs=Object.create(null);let kept=null;
 const calm=id=>{const was=errs[id];delete errs[id];delete out[id];if(was&&S.err===was)set({err:''})};
 const late=(id,p,key,row)=>{const err=errs[id],ps=out[id]??=new Set();ps.add(p);
  const end=ok=>{if(out[id]!==ps)return;ps.delete(p);if(!ps.size)delete out[id];if(ok){own.took(key,row);if(!ps.size&&errs[id]===err)calm(id)}set({})};p.then(()=>end(true),()=>end(false))};
 return {asked,out,
  ask(id,e,what,key,row,write){asked[id]=e;set({});
   return last[id]=(last[id]??Promise.resolve()).then(async()=>{const was=own.now(key);
    try{await write();own.took(key,row);calm(id)}catch(x){if(own.failed(key,row,was,()=>calm(id)))calm(id);else{errs[id]=`Could not ${what}: ${x.message}`;if(x.out)late(id,x.out,key,row);set({err:errs[id]})}}
    finally{if(asked[id]===e){delete asked[id];set({})}}})},
  unwritten:pack=>({...kept,...Object.fromEntries(Object.entries(asked).map(([id,e])=>[id,pack(id,e)]))}),
  keep:k=>{kept=k},take:()=>{const k=Object.entries(kept??{});kept=null;return k}}};
