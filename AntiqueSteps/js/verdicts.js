// Verdicts, the page's side (the pure rules are verdict.js, the db's rows db.js): for the shown node a labelled group of three buttons (Approve, Changes, Comment) and a Blocking box,
// and on every book with a verdict a seal. What is shown comes from S (store.js): the submitted rows S.vsubs and this user's draft, which is in the drafts list with kind 'verdict'
// (comments.js). A click only calls setVerdict(), which writes the draft through DB; paintVerdict() mirrors S into the page, as paintComments() does. The text comes from the db
// (an author, a tip), so it only ever reaches the page as textContent, never as markup.
const NODES=Object.assign(Object.create(null),Object.fromEntries(R.map(n=>[n.id,{tip:n.tip,parents:n.parents??[]}])));   // the branches the page has now (a pending step has no tip, and is nobody's ancestor)
const tipsNow=id=>tipsOf(id,NODES);
const draftOf=id=>left().find(d=>d.kind==='verdict'&&d.node===id);
const verdictOf=id=>shownVerdict(id,S.vsubs,draftOf(id),tipsNow(id));
const SEAL={approve:'Approved',changes:'Changes',comment:'Comment'};
// One write at a time, in the order of the clicks, so the draft the db ends with is the last one asked for. Until a click's write has settled, what it asked for is what the
// page shows and what the next click is judged against (`asked`: node -> {r: the verdict the node will show, or null}), not the last acknowledged write.
let vchain=Promise.resolve();const asked=Object.create(null);
const curOf=id=>id in asked?asked[id].r:verdictOf(id);
const ask=(node,r,what,write)=>{const e=asked[node]={r};set({});
 return vchain=vchain.then(async()=>{try{await write();if(S.err.startsWith(`Could not ${what}:`))set({err:''})}catch(x){set({err:`Could not ${what}: ${x.message}`})}
  finally{if(asked[node]===e){delete asked[node];set({})}}})};
const BUSY='A submit is running: wait for it to finish before changing a verdict.';
// confirm: the same verdict again on the tips of now (Confirm again, or pressing the verdict that is already pressed while it is stale).
const setVerdict=(node,verdict,blocking,confirm)=>{
 if(!DB)return;if(S.busy)return set({err:BUSY});
 const cur=curOf(node);if(cur&&!cur.stale&&cur.verdict===verdict&&cur.blocking===blocking&&!confirm)return;   // nothing would change
 // the versions written over, and this one, are this tab's own past: comments.js, `written`
 const id='v-'+node,over=[draftOf(node)?.at,asked[node]?.r?.at].filter(Boolean),
  rec=mkVerdict({node,verdict,blocking:verdict==='approve'?false:blocking,tips:tipsNow(node),author:DB.author,at:Math.max(Date.now(),...[...over,...sentIds.get(id)??[]].map(t=>t+1))});
 written.set(id,new Set([...written.get(id)??[],...over,rec.at]));
 return ask(node,{...rec,source:'draft',changes:[],stale:false},`save the verdict on ${node}`,()=>track(DB.putDraft(id,rec),id,{...rec,id}))};
const clearVerdict=node=>{if(!DB)return;if(S.busy)return set({err:BUSY});const id='v-'+node;
 return ask(node,shownVerdict(node,S.vsubs,null,tipsNow(node)),`discard the verdict draft on ${node}`,()=>track(DB.dropDraft(id),id,null))};
const paintVerdict=()=>{
 const up=S.dl==='ok'&&S.db==='ok';
 for(const n of R){const v=curOf(n.id),bk=document.getElementById('book-'+n.id),seal=document.getElementById('seal-'+n.id),tone=toneOf(v);
  ['ok','warn','idle'].forEach(t=>bk.classList.toggle(t,t===tone));bk.classList.toggle('sealed',!!v);bk.classList.toggle('stale',!!v?.stale);
  seal.hidden=!v;seal.className='seal '+tone+(v?.stale?' stale':'')+(v?.blocking?' blocking':'');
  seal.firstElementChild.textContent=v?SEAL[v.verdict]:'';seal.lastElementChild.textContent=v?[v.blocking&&'blocking',v.stale&&'stale'].filter(Boolean).join('\n'):''}
 const box=document.getElementById('verdict');if(!box)return;
 const n=S.sel,v=up?curOf(n):null,btns=[...box.querySelectorAll('.vbtns button')],cb=box.querySelector('#vblock');
 btns.forEach((b,i)=>{const on=v?.verdict===b.dataset.v;b.setAttribute('aria-pressed',on);b.tabIndex=v?(on?0:-1):i?-1:0;b.disabled=!up});   // one Tab stop: the pressed one, else the first
 cb.checked=!!v?.blocking;cb.disabled=!up||!v||v.verdict==='approve';
 box.classList.toggle('stale',!!v?.stale);
 const later=S.older?' Some submitted rows could not be loaded, so this may not be the newest verdict.':S.loading&&v?' Still loading the submitted verdicts, so this may not be the newest one.':'';
 box.querySelector('#vstate').textContent=S.db==='none'?'Verdicts need the database capability, and this page cannot reach it, so it cannot save a verdict.':
  S.dl==='late'?'The database has not answered, so verdicts are not shown and none can be set yet.':!up?'Loading verdicts...':!v&&S.loading?'Loading submitted verdicts...':
  (v?(v.source==='draft'?'Draft, not submitted.':`Submitted by ${label(v,DB?.author)}.`)+(v.stale?' '+staleLabel(v.changes,n):''):'No verdict yet.')+later;
 box.querySelector('#vconfirm').hidden=!v?.stale;box.querySelector('#vclear').hidden=v?.source!=='draft'};
// Called once by ui.js, after it has made `review`.
const wireVerdicts=()=>{
 review.addEventListener('click',e=>{const b=e.target.closest('.vbtns button');
  if(b)return setVerdict(S.sel,b.dataset.v,!!document.getElementById('vblock').checked&&b.dataset.v!=='approve');
  if(e.target.closest('#vconfirm')){const v=curOf(S.sel);if(v)setVerdict(S.sel,v.verdict,v.blocking,true)}
  else if(e.target.closest('#vclear'))clearVerdict(S.sel)});
 review.addEventListener('change',e=>{if(e.target.id!=='vblock')return;const v=curOf(S.sel);if(v&&v.verdict!=='approve')setVerdict(S.sel,v.verdict,e.target.checked,v.stale)});
 // Arrow keys move to the next button and press it, like the colour-scheme toggle (Alt+Left is the browser's Back).
 review.addEventListener('keydown',e=>{const g=e.target.closest('.vbtns'),d={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];if(!g||!d||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();const bs=[...g.querySelectorAll('button')],n=bs[(bs.indexOf(e.target)+d+bs.length)%bs.length];setVerdict(S.sel,n.dataset.v,document.getElementById('vblock').checked&&n.dataset.v!=='approve');n.focus()})};
