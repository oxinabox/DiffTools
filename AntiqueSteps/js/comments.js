// Comments: our own + on each row, and a button in the heading of the node, of each file and of each commit, open a composer under it; drafts and submitted comments sit there too; the bar at the window's bottom counts the drafts
// and has Submit. What the page shows is S (store.js): S.drafts and S.subs are the db's (db.js), S.compose is the open composer (kept in the hot
// snapshot, so text typed but not saved survives a republish). Clicks only call set() or the db handle DB, never the DOM. DB is null without the db capability or a user id.
// The drafts list also holds the verdict drafts (kind: 'verdict', verdicts.js): they are counted, written by Submit and warned about like comments, but have no card (unless their node is gone).
// A draft on a node that is not in the stack any more is still sent, so it is listed in a box of its own (#gone), whichever node is shown; submitted comments on one are there too, folded.
let newId=null,retryOlder=null,DB=null,attempt=null,lastAt=0,focusNext=false,painted=null,paintedGone=null,skipD=0,skipS=0,skipM=0,revealed=new Set();
const rid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
// The drafts the page shows (S.drafts) are the db's, plus what each acknowledged write made of its draft until a snapshot agrees (writes.js): Submit must not send a
// draft that was deleted, or the old text of an edited one, in between.
// A draft's versions are told apart by `at` (an edit gives it a new one), compared for equality only: another device's clock may be ahead or behind. `written` (id -> versions,
// in order) is what this tab wrote or wrote over; `sentIds` (id -> versions) what it submitted and what that was written over, hidden even before the submitted rows show up,
// so a second Submit cannot send them again. A version written later, here or in another tab, is a draft like any other.
const sentIds=new Map(),written=new Map(),own=acks((d,r)=>d.at===r.at,l=>set({drafts:l}),()=>S.dl==='ended');
const addAts=(m,id,ats)=>m.set(id,new Set([...m.get(id)??[],...ats])),gone=d=>!!sentIds.get(d.id)?.has(d.at);
const markSent=d=>{const w=[...written.get(d.id)??[]];addAts(sentIds,d.id,[...w.slice(0,w.indexOf(d.at)+1),d.at])};
const left=()=>unsent(S.drafts,S.subs,S.vsubs).filter(d=>!gone(d)),withNewer=d=>({...d,newer:newerSent(d,S.subs,S.vsubs)});
// A verdict is not sent until the submitted ones have all been read: without them it could be ordered below one, or be a leftover draft that was already sent.
const waitsForVerdicts=ds=>S.vread!=='ok'&&ds.some(d=>d.kind);
// Every draft write goes through here: while any is unanswered, Submit is off, so it can only send drafts as the reviewer left them. One without an answer in time (its error's `out`, db.js)
// is held, and its error gets `done` (writes.js, hold).
const track=async(p,id,row,again)=>{if(id)own.ours(id,row);set({pending:S.pending+1});try{const r=await p;if(id)own.took(id,row??null);return r}
 catch(x){if(x.out)(x.done=own.hold(x.out,id,row??null,again)).catch(()=>{});else if(id&&!again&&!REFUSED.includes(x.code))unsure(id,row??null,true)();throw x}finally{set({pending:S.pending-1})}};
// A comment draft's writes go one at a time, so that the last one asked for is the last one made.
const turn=Object.create(null),inTurn=(id,f)=>turn[id]=(turn[id]??Promise.resolve()).then(f,f);
// The write of a comment draft that ended in `unavailable` or another error that is no refusal may land after a later one: then what the later one made of the draft is written again (verdicts: writes.js, clicks).
const unsure=(id,row,quiet='first')=>()=>{own.hold(undefined,id,row,true,quiet).then(late=>late&&inTurn(id,()=>{const r=own.last(id);
 return track(r?DB.putDraft(id,(({id:_,...d})=>d)(r),unsure(id,r)):DB.dropDraft(id,unsure(id,null)),id,r)}).catch(x=>tellDraft(x,'save the draft')))};
// A comment draft's write failed, or has no answer yet: then the message changes with the outcome.
const tellDraft=(x,did)=>{const err=saidOf(x,did);set({err});x.done?.then(()=>'',y=>saidOf(y,did)).then(now=>{if(S.err===err)set({err:now})})};
// A composer kept in the snapshot, if it is one: anything else (an older page's) is dropped.
const okCompose=k=>{const c=k&&typeof k==='object'&&{...k,commit:typeof k.commit==='string'?k.commit:null};return c&&rowOk({...c,key:'',author:null,at:0})?{...composeOf(c),body:c.body,edit:typeof c.edit==='string'?c.edit:null}:null};
// What a comment is on, of a row or of the composer: only the fields its kind has (the db takes no undefined).
const only=(c,...ks)=>Object.fromEntries(ks.filter(k=>c[k]!==undefined).map(k=>[k,c[k]])),onOf=c=>only(c,'scope','node','commit','subject','path','side'),composeOf=c=>({...onOf(c),...only(c,'tip','line','text')});
const diffsetOf=(node,commit)=>[...document.querySelectorAll('.diffset[data-node]')].find(d=>d.dataset.node===node&&(d.dataset.commit||null)===commit);
const rowsIn=ds=>[...ds.querySelectorAll('.row[data-line]')].map(el=>({el,id:el.id,path:el.dataset.path,side:el.dataset.side,line:+el.dataset.line,text:el.querySelector('pre').textContent}));
// The headings that take comments, of the shown node: el is what the comments go under, btn the button.
const headsIn=()=>[...review.querySelectorAll('button.wide')].map(btn=>({btn,id:btn.id,el:btn.closest('header,.fhead')??btn.parentElement.querySelector('summary'),scope:btn.dataset.scope,commit:btn.dataset.commit??null,path:btn.dataset.path}));
// Where a comment (or the composer) goes on the page: a row or a heading of the shown node, or null (outdated).
const spotOf=(c,rowsOf=rowsIn)=>{if(c.node!==S.sel)return null;if(c.scope)return place(c,headsIn());const ds=diffsetOf(c.node,c.commit);return ds?place(c,rowsOf(ds)):null};
// The name a diff's header gives a renamed file, or undefined. (Not a copied one: that is still there under its old name.)
const newName=(diff,path)=>diff.split(`\nrename from ${path}\nrename to `)[1]?.split('\n',1)[0];
// the one place markup enters the page (html`` output only: line.js)
const put=(el,where,h)=>el.insertAdjacentHTML(where,markup(h));
// A row that is out of sight is brought into it, so a comment never is: unchanged lines git left out (open the gap), a folded generated file (show it),
// a closed commit (opened at once, so that a composer in it can take the focus; returns its id, for the caller to add to S.open: the page mirrors S, and would close it again).
const reveal_=row=>{
 const g=row.closest('.gaprows[hidden]');if(g){g.hidden=false;document.querySelector(`[aria-controls="${g.id}"]`)?.setAttribute('aria-expanded','true')}
 const c=row.closest('.code[hidden]');if(c){c.hidden=false;const b=document.querySelector(`[aria-controls="${c.id}"]`);b?.setAttribute('aria-expanded','true');if(b)b.textContent=b.textContent.replace(/^\w+/,'Hide')}
 const d=row.closest('details');if(!d||d.open)return null;d.open=true;return d.id};
// a box emptied, but for the composer: taken out and put back it would lose the focus
const empty=box=>[...box.children].forEach(x=>x.matches('.composer')||x.remove());
// Put every comment of the shown node where it belongs, the open composer, and the bar's count and messages. Cards are rebuilt only when the node, the
// drafts or the submitted rows changed, and the composer is only moved when its row changed, so typing does not rebuild anything.
const paintComments=()=>{
 const node=review.querySelector('section.node'),drafts=left(),n=drafts.length,nv=drafts.filter(d=>d.kind).length,out=document.getElementById('outdated'),held=waitsForVerdicts(drafts),bar=document.getElementById('batch');
 const kinds=[[n-nv,'comment'],[nv,'verdict']].filter(([k])=>k).map(([k,what])=>`${k} ${what}${k>1?'s':''}`).join(', ');
 const past=[...new Set(drafts.filter(d=>newerSent(d,S.subs,S.vsubs)).map(d=>d.node))].sort();
 document.documentElement.dataset.db=S.db;
 bar.classList.toggle('quiet',!n&&!S.err&&!S.older&&S.dl!=='ended'&&S.dl!=='late');
 say(document.getElementById('count'),S.db==='none'?`Comments need ${S.need}, so it cannot save comments.`:S.db==='view'?'You can view this review, but not save comments on it.':
  (S.dl==='ended'?'Your drafts stopped updating: reload the page. Until then some may be missing or old here, and nothing can be submitted.':S.dl==='late'?'The database has not answered, so your drafts are not shown and nothing can be submitted yet.':S.dl==='wait'?'Loading drafts...':n?`${kinds}, ${S.busy&&attempt?'submitting...':'not submitted'}${past.length?` (dated before what you submitted: ${past.join(', ')})`:''}`:'No drafts, nothing to submit')+(S.compose?.edit?' (finish the edit first)':S.compose?.body.trim()?' (a comment is typed but not saved)':'')+(S.pending?' (saving...)':'')+
  (!held?'':S.vread==='wait'?' (reading the submitted verdicts before a verdict can be sent)':' (not sent yet: the submitted verdicts could not be loaded, so this one could be ordered wrongly; press Retry)')+
  (own.waits()?' (Submit waits: no answer yet whether your last changes are saved; reload to check)':''));
 document.getElementById('submit').disabled=!n||held||own.waits()||S.busy||S.db!=='ok'||S.dl!=='ok'||!!S.compose?.edit||S.pending>0;
 say(document.getElementById('err'),S.err);
 document.getElementById('older').hidden=document.getElementById('retry').hidden=!S.older;
 say(document.getElementById('oldertext'),`Some submitted comments or verdicts could not be loaded (${S.older} read${S.older>1?'s':''} got no answer).`);
 say(document.getElementById('note'),S.skipped?`${S.skipped} row${S.skipped>1?'s':''} in the database had an unexpected shape and ${S.skipped>1?'are':'is'} not shown.`:'');
 const gone=document.getElementById('gone'),away=drafts.filter(d=>!Object.hasOwn(NODES,d.node)&&d.id!==S.compose?.edit).sort((a,b)=>a.node<b.node?-1:a.node>b.node?1:a.at-b.at).map(withNewer),goneSubs=S.subs.filter(c=>!Object.hasOwn(NODES,c.node)).sort((a,b)=>a.node<b.node?-1:a.node>b.node?1:a.at-b.at),
  goneV=Object.values(Object.fromEntries(S.vsubs.filter(r=>!Object.hasOwn(NODES,r.node)).sort((a,b)=>a.at-b.at).map(r=>[r.node,r]))),gsig=JSON.stringify([away,goneSubs,goneV]);   // goneV: the newest verdict on each
 if(paintedGone!==gsig){paintedGone=gsig;const was=gone.querySelector('details'),open=was?.open,held=was?.contains(document.activeElement);empty(gone);
  const sent=[[goneSubs,'comment'],[goneV,'verdict']].filter(([l])=>l.length).map(([l,what])=>`${l.length} submitted ${what}${l.length>1?'s':''}`).join(', ');
  if(away.length||sent)put(gone,'afterbegin',html`<h3>On branches that are not in the stack any more</h3>${away.length?html`<p class="empty">Submit review sends these drafts too. Delete the ones you do not want to send.</p>`:''}${
   away.map(d=>d.kind?verdictCard(d,DB?.author):card({...d,draft:true,gone:true},DB?.author))}${sent?html`<details><summary>${sent}</summary>${goneV.map(r=>html`<p>Verdict on ${r.node}: ${r.verdict}${r.blocking?', blocking':''}. Submitted by ${label(r,DB?.author)}.</p>`)}${goneSubs.map(c=>card({...c,gone:true},DB?.author))}</details>`:''}`);
  const now=gone.querySelector('details');if(now){now.open=!!open;if(held)now.querySelector('summary').focus({preventScroll:true})}}
 const need=new Set(),sig=JSON.stringify([S.sel,left().filter(d=>!d.kind),S.subs,S.compose?.edit]),rows=new Map(),rowsOf=ds=>rows.get(ds)??rows.set(ds,rowsIn(ds)).get(ds);
 if(node&&painted?.node!==node)revealed=new Set();   // a node drawn again has its gaps and files folded again
 if(node&&(painted?.node!==node||painted.sig!==sig)){painted={node,sig};
  document.querySelectorAll('.cmts').forEach(x=>x.remove());
  empty(out);
  const mine=[...left().filter(d=>!d.kind).map(d=>({...withNewer(d),draft:true})),...S.subs].filter(c=>c.node===S.sel&&c.id!==S.compose?.edit).sort((a,b)=>(a.at??0)-(b.at??0)),at=new Map(),lost=[];
  for(const c of mine){const r=spotOf(c,rowsOf),tip=byId[S.sel].tip;
   if(r)at.set(r.id,{el:r.el,cs:[...at.get(r.id)?.cs??[],c.scope&&!c.commit&&c.tip!==tip?{...c,older:short(c.tip)}:c]});
   else lost.push({...c,outdated:true,renamed:c.scope==='file'&&!c.commit&&newName(byId[S.sel].diff,c.path)})}
  at.forEach(({el,cs},id)=>{put(el,'afterend',html`<div class="cmts">${cs.map(c=>card(c,DB?.author))}</div>`);if(cs.some(c=>!revealed.has(c.id+'|'+id)))need.add(reveal_(el));cs.forEach(c=>revealed.add(c.id+'|'+id))});   // opened once: a reader who then closes it keeps it closed
  if(lost.length)put(out,'afterbegin',html`<h3>Outdated comments</h3><p class="empty">What these were made on has changed or is gone in this version.</p>${lost.map(c=>card(c,DB?.author))}`)}
 // the open composer: under its row or heading (after the comments there), or at the end of the outdated box when that is gone, or of the box above when its node is
 const c=S.compose&&(S.compose.node===S.sel||!Object.hasOwn(NODES,S.compose.node))?S.compose:null,r=c&&spotOf(c,rowsOf),box=c?.node===S.sel?out:gone;
 let form=document.querySelector('.composer');
 const anchor=r&&(r.el.nextElementSibling?.classList.contains('cmts')?r.el.nextElementSibling:r.el),where=c&&(r?r.id:box.id)+'|'+c.edit;
 if(form&&(!c||form.dataset.at!==where||r&&form.previousElementSibling!==anchor)){form.remove();form=null}
 if(c&&!form){if(r){put(anchor,'afterend',composerHtml(c));need.add(reveal_(r.el))}else put(box,'beforeend',composerHtml(c));
  form=document.querySelector('.composer');form.dataset.at=where;form.querySelector('textarea').value=c.body;redraw.observe(form.querySelector('textarea'));
  if(focusNext){form.querySelector('textarea').focus();form.scrollIntoView({block:'nearest'});focusNext=false}}
 if(form){form.querySelector('.save').disabled=!c.body.trim()||S.db!=='ok'||S.busy&&!!c.edit||S.saving;form.querySelector('.cancel').disabled=S.saving;form.querySelector('textarea').readOnly=S.saving}
 for(const x of [out,gone])if(x)x.hidden=!x.children.length;
 need.delete(null);if(need.size)set({open:[...new Set([...S.open,...need])]})};
// Where the comment really is in the diff now (a composer restored after a republish may carry an old tip and line): its row's line and text, the diff's tip.
const anchorOf=c=>{const r=spotOf(c),a={...only(c,'tip','line','text'),...(r&&{tip:c.commit??byId[c.node].tip,...only(r,'line','text')})};
 return {...a,key:anchorKey({...c,...a})}};
// Where keyboard focus goes when the composer closes: the button it was opened with (an edited draft: that card's Edit), so a screen reader keeps its place.
const back=(c,id)=>{const r=spotOf(c);
 (c.edit?[...document.querySelectorAll('.cmt')].find(x=>x.dataset.id===id)?.querySelector('.edit'):r&&(r.btn??r.el.querySelector('button.add')))?.focus({preventScroll:true})};
// ...but only if the reader has not moved on while it was saving: focus on nothing, or still in the composer or a card.
const stayed=()=>{const a=document.activeElement;return !a||a===document.body||!!a.closest('.composer,.cmt')};
// The edit of a draft that is gone (deleted, or submitted elsewhere) is refused, now and at every try. Once a confirmed list lacks the draft too, the box becomes a new comment, so its text can be saved.
// (refusedEdit: the draft's id. Asked at the refusal and again at every list, since the one that proves it may come later.)
let refusedEdit=null;
const editGone=()=>{const id=refusedEdit,c=S.compose;if(!id||S.saving||c?.edit!==id||S.dl!=='ok'||!own.confirmed()||own.waits(id)||own.raw().some(r=>r.id===id))return;
 const sent=S.subs.some(x=>x.id.startsWith(id+'-'));refusedEdit=newId=null;own.forget([id]);focusNext=stayed();   // forget: its last save is believed for a while (writes.js), so it would still be shown and sent
 set({compose:{...c,edit:null},err:`This draft was ${sent?'submitted':S.loading||S.older?'deleted or submitted':'deleted'}. Your text is still here: Save draft keeps it as ${sent?'a second comment':'a new one'}.`})};
const saveCompose=async()=>{const c=S.compose;if(!c||!c.body.trim()||S.db!=='ok'||S.saving||S.busy&&c.edit)return;refusedEdit=null;set({saving:true});
 if(newId&&S.subs.some(x=>x.id.startsWith(newId+'-')))newId=null;   // a draft that was submitted is never written to again
 try{const d=S.drafts.find(x=>x.id===c.edit),id=c.edit||(newId??=rid()),now={body:c.body.trim(),at:Math.max(Date.now(),...[d?.at??0,d&&newerSent(d,S.subs,[])?.at||0,...written.get(id)??[]].map(t=>t+1))},row=c.edit?d&&{...d,...now}:{...onOf(c),...anchorOf(c),author:DB.author,...now};
  addAts(written,id,d?[d.at,now.at]:[now.at]);
  await inTurn(id,()=>c.edit?track(DB.editDraft(id,now,row&&unsure(id,row)),row&&id,row):track(DB.putDraft(id,row,unsure(id,{...row,id})),id,{...row,id}));
  const keep=stayed();newId=null;set({compose:null,err:''});if(keep)back(c,id)}catch(e){tellDraft(e,'save the draft');if(c.edit&&REFUSED.includes(e.code))refusedEdit=c.edit}finally{set({saving:false});editGone()}};
// Submit: the shared rows, then the marker. A retry of the same drafts reuses the batch id and time, so what it writes again is the same docs with the same data.
const submit=async()=>{const ds=left();if(S.busy||S.pending||!DB||!ds.length||S.compose?.edit||waitsForVerdicts(ds)||own.waits())return;
 // lastAt: a new batch is later than every one this tab tried, since one that failed may still land. `attempt` cannot say so: a Submit that went in ends it.
 const key=JSON.stringify(ds.map(rowIdOf));if(attempt?.key!==key)attempt={key,id:rid(),at:Math.max(Date.now(),lastAt+1)};
 // The newest submitted time wins (verdict.js), so a batch with a verdict goes above every other batch's verdict seen, whatever that device's clock says. If that moves a
 // failed try's time, it is a new batch: that try's marker may have landed, and a submitted batch is never rewritten.
 const top=S.vsubs.reduce((t,r)=>r.batch===attempt.id?t:Math.max(t,r.sent+1),attempt.at);
 if(top>attempt.at&&ds.some(d=>d.kind))attempt={key,id:rid(),at:top};
 lastAt=attempt.at;
 if(ds.some(d=>d.id===newId))newId=null;   // the composer may still hold this draft's id (a lost save answer): what is saved while this Submit runs is a new draft
 set({busy:true,err:''});
 // the marker's write is waited for however long it takes (db.js), so say so rather than let it look stuck
 const slow=setTimeout(()=>set({err:'Still waiting for the database to confirm the submit. Your drafts are saved and stay until it does; if you reload, check whether they show as submitted.'}),15000);let answered;
 try{answered=await DB.submit(planSubmit(ds,DB.author,attempt.id,attempt.at));clearTimeout(slow);ds.forEach(markSent);attempt=null;own.forget(ds.map(d=>d.id));
  set({err:!answered?"Submitted, but the database's answer was lost. Reload to check.":S.err.startsWith('Still waiting')?'':S.err})}
 catch(e){clearTimeout(slow);set({busy:false,err:`Submit failed (${e.message}). Your drafts are kept, but the batch may or may not have been written. Press Submit to try again: if you change nothing before that, nothing is applied twice.`});return}
 // the drafts' deletes, only once the marker's own write was answered: a list that has the marker can still be wrong. One not deleted is hidden anyway, since the submitted row has its id (unsent)
 // One at a time, so a big batch does not run into the service's rate limit. One that gets no answer ends it: the rest would wait as long.
 // A version another tab wrote is not ours to delete. shortcut: only the last snapshot says so, a write it has not shown yet is deleted; the db has no delete-if.
 if(answered)for(const d of ds){const x=own.raw().find(r=>r.id===d.id);if(x&&!gone(x))continue;try{if(d.kind)await dropSent(d.node);else{await DB.dropDraft(d.id);own.took(d.id,null);own.forget([d.id])}}catch(e){if(!e?.code)break}}
 set({busy:false,err:S.err.startsWith('A submit is running')?'':S.err})};
const startComments=async()=>{let h;const need='to know who you are, and this page cannot tell';
 try{h=await openDb(window.claude)}catch(e){return set({db:'none',need,err:'Comments are off: '+e.message+' (drafts are not written anywhere until it does)'})}
 if(!h)return set({db:'none'});
 if(!h.author)return set({db:'none',need});
 const fail=e=>set({err:'The comment database reported: '+(e?.message??e)});
 DB=h;set({db:h.canWrite?'ok':'view'});
 if(h.canWrite)h.watchDrafts((l,n,ok,p)=>{skipD=n;set({drafts:own.snap(l,p),skipped:skipD+skipS+skipM,dl:ok?'ok':S.dl==='late'?'late':'wait'});editGone()},e=>{fail(e);set({dl:'ended'})},()=>set({dl:'late'}));
 retryOlder=h.watchShared((l,n,f,v,w,r)=>{skipS=n;
  // a Submit that failed because nothing said whether its marker was in: this list has it
  if(!S.busy&&attempt&&[...l,...v].some(r=>r.batch===attempt.id)){attempt=null;if(S.err.startsWith('Submit failed'))set({err:''})}
  set({subs:l,vsubs:v,skipped:skipD+skipS+skipM,older:f,loading:w,vread:r})},fail).retry;rewrite();
 if(h.canWrite)startMarks(fail,n=>{skipM=n;set({skipped:skipD+skipS+skipM})})};
// Called once by ui.js, after it has made `review`.
const wireComments=()=>{
 const main=review.parentElement;   // the shown node, and the box of drafts whose node is gone
 main.addEventListener('click',e=>{
  const add=e.target.closest('button.add'),on_=e.target.closest('.cmt'),id=on_?.dataset.id;
  const edit=e.target.closest('.cmt .edit'),del=e.target.closest('.cmt .del');
  if((edit||del)&&S.busy)return set({err:'A submit is running: wait for it to finish before editing or deleting a draft.'});
  // finish or cancel the open composer first: it is shown (focus it), or it is on another node (go there)
  if((add||edit)&&S.compose?.body.trim()&&S.compose.edit!==id){
   if(document.querySelector('.composer'))return document.querySelector('.composer textarea').focus();
   focusNext=true;return set({sel:S.compose.node})}
  if(add?.dataset.scope){newId=null;focusNext=true;const {scope,commit=null,path}=add.dataset,n=byId[S.sel];
   set({compose:{...composeOf({scope,node:n.id,commit,tip:commit??n.tip,path,subject:n.commits.find(c=>c.sha===commit)?.subject}),body:'',edit:null}})}
  else if(add){newId=null;
   const row=add.closest('.row'),ds=row.closest('.diffset');focusNext=true;
   set({compose:{node:ds.dataset.node,commit:ds.dataset.commit||null,tip:ds.dataset.tip,path:row.dataset.path,side:row.dataset.side,line:+row.dataset.line,text:row.querySelector('pre').textContent,body:'',edit:null}})}
  else if(edit){const d=S.drafts.find(x=>x.id===id);if(d){focusNext=true;set({compose:{...composeOf(d),body:d.body,edit:id}})}}
  else if(e.target.closest('.vdrop'))clearVerdict(id.slice(2));   // v-<node>
  else if(del)inTurn(id,()=>track(DB?.dropDraft(id,unsure(id,null)),id,null)).catch(x=>tellDraft(x,'delete the draft'));
  else if(e.target.closest('.composer .cancel')){if(!S.saving){const c=S.compose,keep=stayed();newId=null;set({compose:null});if(c&&keep)back(c,c.edit)}}});
 main.addEventListener('input',e=>{if(e.target.matches('.composer textarea'))set({compose:{...S.compose,body:e.target.value}})});
 main.addEventListener('submit',e=>{e.preventDefault();saveCompose()});
 document.getElementById('submit').addEventListener('click',submit);
 document.getElementById('retry').addEventListener('click',()=>retryOlder?.());
 // The bar's height follows its text. When it grows over what has the focus (its whole composer, if it is in one), that is scrolled clear of it;
 // not if it was partly behind the bar before, where the reader had scrolled it: the page would jump.
 const bar=document.getElementById('batch');let tall=bar.offsetHeight;
 new ResizeObserver(()=>{document.documentElement.style.scrollPaddingBottom=bar.offsetHeight+parseFloat(getComputedStyle(bar).bottom)+4+'px';
  const a=document.activeElement,f=a?.closest('.composer')??a,end=f?.getBoundingClientRect().bottom,box=bar.getBoundingClientRect(),was=box.bottom-tall;tall=bar.offsetHeight;
  if(f&&f!==document.body&&!bar.contains(f)&&end>box.top&&end<=was+1)f.scrollIntoView({block:'nearest'})}).observe(bar);
 // Leaving with drafts not submitted, a write still out, or text typed and not saved, asks first; with none, not.
 addEventListener('beforeunload',e=>{if(left().length||S.pending||own.waits()||S.compose?.body.trim()){e.preventDefault();e.returnValue=''}});
 };
