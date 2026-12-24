// Verdicts, the page's side (the pure rules are verdict.js, the db's rows db.js): for the shown node a labelled group of three buttons (Approve, Changes, Comment) and a Blocking box,
// and on every book with a verdict a seal. What is shown comes from S (store.js): the submitted rows S.vsubs and this user's draft, which is in the drafts list with kind 'verdict'
// (comments.js). A click only calls setVerdict(), which writes the draft through DB; paintVerdict() mirrors S into the page, as paintComments() does. The text comes from the db
// (an author, a tip), so it only ever reaches the page as textContent, never as markup.
const NODES=Object.assign(Object.create(null),Object.fromEntries(R.map(n=>[n.id,{tip:n.tip,parents:n.parents??[]}])));   // the branches the page has now (a pending step has no tip, and is nobody's ancestor)
const tipsNow=id=>tipsOf(id,NODES);
const draftOf=id=>left().find(d=>d.kind==='verdict'&&d.node===id);
const verdictOf=id=>shownVerdict(id,S.vsubs,draftOf(id),tipsNow(id));
const SEAL={approve:'Approved',changes:'Changes',comment:'Comment'};
// The clicks on verdicts (writes.js); asked: node -> {r: the verdict the node will show, or null; rec: the draft asked for, null to discard it}.
// Made again (redo): Submit's delete only for a version it sent or that was written over by it (gone, comments.js); one pressed after that is a draft.
const vclicks=clicks(own,(node,e)=>{if(!e.sent)return ask(node,e.rec);const x=own.raw().find(r=>r.id==='v-'+node);if(x&&gone(x))dropSent(node).catch(()=>{})});
const dropSent=node=>vclicks.drop(node,{sent:true},'v-'+node,unsure=>DB.dropDraft('v-'+node,unsure));  // Submit's (comments.js)
const curOf=id=>id in vclicks.asked?vclicks.asked[id].r:verdictOf(id);
const ask=(node,rec)=>{const id='v-'+node;
 return vclicks.ask(node,{r:shownVerdict(node,S.vsubs,rec,tipsNow(node)),rec},rec?`save the verdict on ${node}`:`discard the verdict draft on ${node}`,id,rec&&{...rec,id},
  unsure=>track(rec?DB.putDraft(id,rec,unsure):DB.dropDraft(id,unsure),id,rec&&{...rec,id},true))};
const BUSY='A submit is running: wait for it to finish before changing a verdict.';
// confirm: the same verdict again on the tips of now (Confirm again, or pressing the verdict that is already pressed while it is stale).
const setVerdict=(node,verdict,blocking,confirm)=>{
 if(S.db!=='ok')return;if(S.busy)return set({err:BUSY});
 const cur=curOf(node);if(cur&&!cur.stale&&cur.verdict===verdict&&cur.blocking===blocking&&!confirm&&!own.unknown('v-'+node)&&!(cur.source==='draft'&&newerSent(cur,[],S.vsubs)))return;   // nothing would change (a draft dated before what was submitted gets a new time), and no write that may still land would change it
 // the versions written over, and this one, are this tab's own past: comments.js, `written`
 const id='v-'+node,over=[draftOf(node)?.at,vclicks.asked[node]?.r?.at].filter(Boolean),
  rec=mkVerdict({node,verdict,blocking:verdict==='approve'?false:blocking,tips:tipsNow(node),author:DB.author,at:Math.max(Date.now(),...[...over,...S.vsubs.filter(r=>r.node===node&&r.author===DB.author).map(r=>r.at),...sentIds.get(id)??[],...written.get(id)??[]].map(t=>t+1))});
 written.set(id,new Set([...written.get(id)??[],...over,rec.at]));
 return ask(node,rec)};
const clearVerdict=node=>{if(S.db!=='ok')return;if(S.busy)return set({err:BUSY});
 return ask(node,null)};
// What a republish keeps of the clicks not yet written (an Approve left standing after Changes was pressed is a false approval), and the new page writing them.
const unwritten=()=>vclicks.unwritten((n,e)=>({rec:e.rec,over:[...written.get('v-'+n)??[]]}));
const rewrite=()=>{if(S.db!=='ok')return;
 for(const [node,k] of vclicks.take())if(Object.hasOwn(NODES,node)&&Array.isArray(k?.over)&&(k.rec===null||k.rec&&verdictOk(k.rec)&&k.rec.node===node)){written.set('v-'+node,new Set(k.over));ask(node,k.rec&&mkVerdict(k.rec))}};
const paintVerdict=()=>{
 const up=S.dl==='ok'&&S.db==='ok',seen=up||S.db==='view'||S.dl==='ended';   // up: a verdict can be set; seen: what is known can be shown
 for(const n of R){const v=curOf(n.id),bk=document.getElementById('book-'+n.id),seal=document.getElementById('seal-'+n.id),tone=toneOf(v);
  ['ok','warn','idle'].forEach(t=>bk.classList.toggle(t,t===tone));bk.classList.toggle('sealed',!!v);bk.classList.toggle('stale',!!v?.stale);
  seal.hidden=!v;seal.className='seal '+tone+(v?.stale?' stale':'')+(v?.blocking?' blocking':'');
  seal.firstElementChild.textContent=v?SEAL[v.verdict]:'';seal.lastElementChild.textContent=v?[v.blocking&&'blocking',v.stale&&'stale'].filter(Boolean).join('\n'):''}
 const box=document.getElementById('verdict');if(!box)return;
 const n=S.sel,v=seen?curOf(n):null,btns=[...box.querySelectorAll('.vbtns button')],cb=box.querySelector('#vblock');
 btns.forEach((b,i)=>{const on=v?.verdict===b.dataset.v;b.setAttribute('aria-pressed',on);b.tabIndex=v?(on?0:-1):i?-1:0;b.disabled=!up});   // one Tab stop: the pressed one, else the first
 cb.checked=!!v?.blocking;cb.disabled=!up||!v||v.verdict==='approve';
 box.classList.toggle('stale',!!v?.stale);const newer=v?.source==='draft'&&newerSent(v,[],S.vsubs);
 const later=S.older?' Some submitted rows could not be loaded, so this may not be the newest verdict.':S.loading&&v?' Still loading the submitted verdicts, so this may not be the newest one.':'';
 say(box.querySelector('#vstate'),S.db==='none'?`Verdicts need ${S.need}, so it cannot save a verdict.`:
  S.dl==='ended'?'Your drafts stopped updating: reload the page to set a verdict.'+(v?` The last one known here is ${v.source==='draft'?'a draft, not submitted':'submitted'}.`:''):
  S.dl==='late'?'The database has not answered, so verdicts are not shown and none can be set yet.':!seen?'Loading verdicts...':!v&&S.loading?'Loading submitted verdicts...':
  (v?(v.source==='draft'?'Draft, not submitted.'+(newer?' '+newerText(newer):''):`Submitted by ${label(v,DB?.author)}.`)+(v.stale?' '+staleLabel(v.changes,n):''):'No verdict yet.')+later+(S.db==='view'?' You can view verdicts, but not save one.':''));
 box.querySelector('#vconfirm').hidden=!up||!v?.stale||!!newer;box.querySelector('#vclear').hidden=!up||v?.source!=='draft'};
// Called once by ui.js, after it has made `review`.
const wireVerdicts=()=>{
 review.addEventListener('click',e=>{const b=e.target.closest('.vbtns button');
  if(b)return setVerdict(S.sel,b.dataset.v,!!document.getElementById('vblock').checked&&b.dataset.v!=='approve');
  const h=e.target.closest('#vconfirm,#vclear');if(!h)return;
  if(h.id==='vclear')clearVerdict(S.sel);else{const v=curOf(S.sel);if(v)setVerdict(S.sel,v.verdict,v.blocking,true)}
  // both hide themselves once done: the focus goes to the verdict buttons, not to the page
  if(h.hidden)h.closest('#verdict').querySelector('.vbtns button[tabindex="0"]').focus({preventScroll:true})});
 review.addEventListener('change',e=>{if(e.target.id!=='vblock')return;const v=curOf(S.sel);if(v&&v.verdict!=='approve')setVerdict(S.sel,v.verdict,e.target.checked,v.stale)});
 // Arrow keys move to the next button and press it, like the colour-scheme toggle (Alt+Left is the browser's Back).
 review.addEventListener('keydown',e=>{const g=e.target.closest('.vbtns'),d={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];if(!g||!d||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();const bs=[...g.querySelectorAll('button')],n=bs[(bs.indexOf(e.target)+d+bs.length)%bs.length];setVerdict(S.sel,n.dataset.v,document.getElementById('vblock').checked&&n.dataset.v!=='approve');n.focus()})};
