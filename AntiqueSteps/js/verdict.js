// Verdicts, the pure part: what a verdict is, which one a node shows, and whether it is stale. No page, no db (the page's side is verdicts.js, the db's is db.js).
// A verdict is per node: approve, changes or comment, and `blocking` (never on approve). It records `tips`: the node's tip and every ancestor's, when it was set.
const VERDICTS=['approve','changes','comment'];
// Why a verdict is refused, or null.
const verdictProblem=({verdict,blocking})=>!VERDICTS.includes(verdict)?`unknown verdict ${String(verdict)}`:typeof blocking!=='boolean'?'blocking must be true or false':
 verdict==='approve'&&blocking?'an approval is never blocking':null;
// A verdict as a draft record (what is stored, and what a Submit turns into a shared row).
const mkVerdict=v=>{const p=verdictProblem(v);if(p)throw new Error(p);return {kind:'verdict',node:v.node,verdict:v.verdict,blocking:v.blocking,tips:{...v.tips},author:v.author??null,at:v.at}};
const tipsOk=t=>!!t&&typeof t==='object'&&!Array.isArray(t)&&Object.values(t).every(x=>typeof x==='string');
// A record from the database is data: only this shape is a verdict (the rest is ignored, and counted). A shared row also has `batch` and `sent` (db.js checks those).
const verdictOk=d=>typeof d.node==='string'&&verdictProblem(d)===null&&tipsOk(d.tips)&&
 (d.author==null||typeof d.author==='string')&&typeof d.at==='number';
// {id: tip} of a node and every ancestor, from a table of {tip, parents} by id (no prototype, so an id such as toString is a key).
const tipsOf=(id,nodes)=>{const out=Object.create(null),walk=i=>{if(i in out||!nodes[i])return;out[i]=nodes[i].tip;(nodes[i].parents??[]).forEach(walk)};walk(id);return out};
// What differs between the tips a verdict was set on and the tips `now`: [{id, was, now}], the node's own first. now null: it is not an ancestor now (or its branch is gone from the stack);
// was null: it was not an ancestor then. [] is fresh.
const changedTips=(rec,now)=>[...new Set([...Object.keys(now),...Object.keys(rec.tips)])].map(id=>({id,was:Object.hasOwn(rec.tips,id)?rec.tips[id]:null,now:id in now?now[id]:null})).filter(c=>c.was!==c.now);
const staleLabel=(changes,node)=>changes.length?'stale: '+changes.map(c=>c.was===null?`${c.id} was not an ancestor then (now ${short(c.now)})`:
 `${c.id===node?'':c.id+': '}set at ${short(c.was)}, ${c.now===null?'no longer an ancestor':'now '+short(c.now)}`).join('; '):'';
// The verdict a node shows: this user's draft on top, else the newest submitted one (rows: every submitted verdict row; the newest batch with one for the node wins,
// a later batch that says nothing of the node changes nothing), with whether it is stale against `now` (tipsOf the node on the page) and what changed. null: none.
const shownVerdict=(node,rows,draft,now)=>{
 const r=draft?{...draft,source:'draft'}:(x=>x&&{...x,source:'submitted'})(rows.filter(x=>x.node===node).sort((a,b)=>b.sent-a.sent||b.at-a.at||(a.batch<b.batch?1:-1))[0]);
 if(!r)return null;const changes=changedTips(r,now);return {...r,changes,stale:changes.length>0}};
// The book's tone comes only from the person's verdict (none, or only a comment, is neutral), never from what the agent says of itself.
const toneOf=v=>({approve:'ok',changes:'warn'})[v?.verdict]??'idle';
