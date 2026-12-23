// This tab's own writes, from the click until the db's lists show them. Drafts (comments.js), verdicts (verdicts.js) and read marks (marks.js) share it, so a click never seems undone.
const ACK_MS=3000;
// What acknowledged writes made of a list's rows, until a snapshot agrees: a service may answer a write before it sends the snapshot that has it. A write that took a row away is null.
// same(row, written): whether a snapshot's row is the one written. show(list) is called when the list changes by itself.
// An acknowledgement ends when a snapshot has the write, or after ACK_MS: a snapshot may have come before the answer (so no later one need follow), and then
// what another tab does to the row would be hidden for good. If the list's listener has ended() no snapshot will come, and the acknowledgement stays. shortcut: a service that lags more than ACK_MS behind its answers shows the old row again; raise it then.
const acks=(same,show,ended=()=>false)=>{const ack=Object.create(null),nth=Object.create(null);let raw=[],count=0;
 // `snap`: the list is a snapshot that just arrived; only such a list can say a write is in (an older one may agree with it by chance: add then delete, or edit and back).
 const merge=snap=>{const m=new Map(raw.map(d=>[d.id,d]));
  for(const [id,r] of Object.entries(ack)){const d=m.get(id);if(snap&&(r===null?!d:d&&same(d,r)))delete ack[id];else r===null?m.delete(id):m.set(id,r)}
  return [...m.values()]};
 return {raw:()=>raw,snap:l=>{raw=l;return merge(true)},forget:ids=>{ids.forEach(id=>delete ack[id]);show(merge(false))},
  took(id,row){ack[id]=row;const n=nth[id]=++count;show(merge(false));setTimeout(()=>{if(!ended()&&nth[id]===n&&id in ack){delete ack[id];show(merge(false))}},ACK_MS)}}};
// Clicks that each write one doc: a doc's writes go one at a time, in the order of the clicks, so it ends as the last one asked. Until a click's write has settled, what it asked for
// (`asked`: id -> anything) is what the page shows and what the next click is judged against, not the last acknowledged write. A failed write says so, and what was there before shows again.
// A republish must not lose a click whose write is still out: the hot snapshot keeps unwritten(), and the new page writes that again once it has the db (take(); keep() may come before or after).
const clicks=()=>{const asked=Object.create(null),last=Object.create(null);let kept=null;
 return {asked,
  ask(id,e,what,write){asked[id]=e;set({});
   return last[id]=(last[id]??Promise.resolve()).then(async()=>{try{await write();if(S.err.startsWith(`Could not ${what}:`))set({err:''})}catch(x){set({err:`Could not ${what}: ${x.message}`})}
    finally{if(asked[id]===e){delete asked[id];set({})}}})},
  unwritten:pack=>({...kept,...Object.fromEntries(Object.entries(asked).map(([id,e])=>[id,pack(id,e)]))}),
  keep:k=>{kept=k},take:()=>{const k=Object.entries(kept??{});kept=null;return k}}};
