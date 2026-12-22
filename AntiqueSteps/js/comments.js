// Comments: our own + on each row opens a composer under it; drafts and submitted comments sit under their lines; the header counts the drafts
// and has Submit. What the page shows is S (store.js): S.drafts and S.subs are the db's (db.js), S.compose is the open composer (kept in the hot
// snapshot, so text typed but not saved survives a republish). Clicks only call set() or the db handle DB, never the DOM. DB is null without the db capability.
let DB=null,attempt=null,focusNext=false,painted=null;
const rid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const left=()=>unsent(S.drafts,S.subs);
// A composer kept in the snapshot, if it is one: anything else (an older page's) is dropped.
const okCompose=c=>c&&typeof c==='object'&&['node','path','text','body','tip'].every(k=>typeof c[k]==='string')&&['old','new'].includes(c.side)&&Number.isInteger(c.line)?
 {node:c.node,commit:typeof c.commit==='string'?c.commit:null,tip:c.tip,path:c.path,side:c.side,line:c.line,text:c.text,body:c.body,edit:typeof c.edit==='string'?c.edit:null}:null;
const diffsetOf=(node,commit)=>[...document.querySelectorAll('.diffset[data-node]')].find(d=>d.dataset.node===node&&(d.dataset.commit||null)===commit);
const rowsIn=ds=>[...ds.querySelectorAll('.row[data-line]')].map(el=>({el,path:el.dataset.path,side:el.dataset.side,line:+el.dataset.line,text:el.querySelector('pre').textContent}));
const label=c=>c.author==null?'reviewer':c.author===DB?.author?'you':c.author;
const card=c=>`<div class="cmt ${c.draft?'draft':'sent'}" data-id="${esc(c.id)}"><div class="who"><b class="badge${c.draft?'':' sent'}">${c.draft?'Draft':'Submitted'}</b>${esc(label(c))}${c.draft?' · not submitted':''}</div>`+
 (c.outdated?`<blockquote><code>${esc(c.path)}:${c.line} (${c.side})</code> <code class="quote">${esc(c.text)}</code></blockquote>`:'')+
 `<p>${esc(c.body)}</p>${c.draft?'<div class="acts"><button class="edit">Edit</button><button class="del">Delete</button></div>':''}</div>`;
// A row inside unchanged lines git left out is hidden until its hunk header is opened: open it, so a comment is never out of sight.
const reveal_=row=>{const g=row.closest('.gaprows[hidden]');if(!g)return;g.hidden=false;document.querySelector(`[aria-controls="${g.id}"]`)?.setAttribute('aria-expanded','true')};
const composerHtml=c=>`<form class="composer" aria-label="Comment on ${esc(c.path)} line ${c.line}"><div class="where">${c.edit?'Edit draft':'New comment'} on <code>${esc(c.path)}:${c.line}</code> (${c.side})</div>`+
 `<textarea rows="3" maxlength="4000" aria-label="Your comment on ${esc(c.path)} line ${c.line}"></textarea><div class="acts"><button type="submit" class="save">Save draft</button><button type="button" class="cancel">Cancel</button></div></form>`;
// Put every comment of the shown node where it belongs, the open composer, and the header's counter. Cards are rebuilt only when the node, the
// drafts or the submitted rows changed, and the composer is only moved when its row changed, so typing does not rebuild anything.
const paintComments=()=>{
 const node=review.querySelector('section.node'),n=left().length,out=document.getElementById('outdated');
 document.documentElement.dataset.db=S.db;
 document.getElementById('count').textContent=S.db==='none'?'Comments need the database capability, and this page cannot reach it, so it cannot save comments.':
  n?`${n} draft${n>1?'s':''}, not submitted`:'No drafts, nothing to submit';
 document.getElementById('submit').disabled=!n||S.busy||S.db!=='ok';
 document.getElementById('err').textContent=S.err;
 if(!node)return;
 const sig=JSON.stringify([S.sel,S.drafts,S.subs,S.compose?.edit]),rows=new Map(),rowsOf=ds=>rows.get(ds)??rows.set(ds,rowsIn(ds)).get(ds);
 if(painted?.node!==node||painted.sig!==sig){painted={node,sig};
  document.querySelectorAll('.cmts').forEach(x=>x.remove());
  const keep=out.querySelector('.composer');out.replaceChildren(...(keep?[keep]:[]));
  const mine=[...left().map(d=>({...d,draft:true})),...S.subs].filter(c=>c.node===S.sel&&c.id!==S.compose?.edit).sort((a,b)=>(a.at??0)-(b.at??0)),at=new Map(),lost=[];
  for(const c of mine){const ds=diffsetOf(c.node,c.commit),r=ds&&place(c,rowsOf(ds));
   if(r)at.set(r.el,[...at.get(r.el)??[],c]);else lost.push({...c,outdated:true})}
  at.forEach((cs,row)=>{row.insertAdjacentHTML('afterend',`<div class="cmts">${cs.map(card).join('')}</div>`);reveal_(row)});
  if(lost.length)out.insertAdjacentHTML('afterbegin',`<h3>Outdated comments</h3><p class="empty">The line these were made on has changed or is gone in this version.</p>`+lost.map(card).join(''))}
 // the open composer: under its row (after the row's comments), or at the end of the outdated box when its line is gone
 const c=S.compose?.node===S.sel?S.compose:null,ds=c&&diffsetOf(c.node,c.commit),r=ds&&place(c,rowsOf(ds));
 let form=document.querySelector('.composer');
 const anchor=r&&(r.el.nextElementSibling?.classList.contains('cmts')?r.el.nextElementSibling:r.el),where=c&&(r?r.el.id:'out')+'|'+c.edit;
 if(form&&(!c||form.dataset.at!==where||r&&form.previousElementSibling!==anchor)){form.remove();form=null}
 if(c&&!form){if(r){anchor.insertAdjacentHTML('afterend',composerHtml(c));reveal_(r.el)}else out.insertAdjacentHTML('beforeend',composerHtml(c));
  form=document.querySelector('.composer');form.dataset.at=where;form.querySelector('textarea').value=c.body;
  if(focusNext){form.querySelector('textarea').focus();focusNext=false}}
 if(form)form.querySelector('.save').disabled=!c.body.trim()||!DB;
 out.hidden=!out.children.length};
const saveCompose=async()=>{const c=S.compose;if(!c||!c.body.trim()||!DB)return;
 try{if(c.edit)await DB.editDraft(c.edit,c.body.trim());
  else await DB.putDraft(rid(),{node:c.node,commit:c.commit,tip:diffsetOf(c.node,c.commit)?.dataset.tip??c.tip,path:c.path,side:c.side,line:c.line,text:c.text,key:anchorKey(c),body:c.body.trim(),author:DB.author,at:Date.now()});
  set({compose:null,err:''})}catch(e){set({err:'Could not save the draft: '+e.message})}};
// Submit: the shared rows, then the marker. A retry of the same drafts reuses the batch id, so the rows it rewrites are the same docs.
const submit=async()=>{const ds=left();if(S.busy||!DB||!ds.length)return;
 const key=JSON.stringify(ds.map(d=>[d.id,d.body]));if(attempt?.key!==key)attempt={key,id:rid()};
 set({busy:true,err:''});
 try{await DB.submit(planSubmit(ds,DB.author,attempt.id,Date.now()));attempt=null}
 catch(e){set({busy:false,err:`Submit failed (${e.message}). Nothing is submitted and your drafts are kept: press Submit to try again.`});return}
 // the drafts' deletes: one that fails is hidden anyway, since the submitted row has its id (unsent)
 await Promise.allSettled(ds.map(d=>DB.dropDraft(d.id)));set({busy:false})};
const startComments=async()=>{DB=await openDb(window.claude);if(!DB)return set({db:'none'});
 const fail=e=>set({err:'The comment database reported: '+(e?.message??e)});
 set({db:'ok'});DB.watchDrafts(l=>set({drafts:l}),fail);DB.watchShared(l=>set({subs:l}),fail)};
// Called once by ui.js, after it has made `review`.
const wireComments=()=>{
 review.addEventListener('click',e=>{
  const add=e.target.closest('.row button.add'),on_=e.target.closest('.cmt'),id=on_?.dataset.id;
  if((add||e.target.closest('.cmt .edit'))&&S.compose?.body.trim()&&S.compose.edit!==id){document.querySelector('.composer textarea')?.focus();return}   // finish or cancel the open one first
  if(add){
   const row=add.closest('.row'),ds=row.closest('.diffset');focusNext=true;
   set({compose:{node:ds.dataset.node,commit:ds.dataset.commit||null,tip:ds.dataset.tip,path:row.dataset.path,side:row.dataset.side,line:+row.dataset.line,text:row.querySelector('pre').textContent,body:'',edit:null}})}
  else if(e.target.closest('.cmt .edit')){const d=S.drafts.find(x=>x.id===id);if(d){focusNext=true;set({compose:{node:d.node,commit:d.commit,tip:d.tip,path:d.path,side:d.side,line:d.line,text:d.text,body:d.body,edit:id}})}}
  else if(e.target.closest('.cmt .del'))DB?.dropDraft(id).catch(x=>set({err:'Could not delete the draft: '+x.message}));
  else if(e.target.closest('.composer .cancel'))set({compose:null})});
 review.addEventListener('input',e=>{if(e.target.matches('.composer textarea'))set({compose:{...S.compose,body:e.target.value}})});
 review.addEventListener('submit',e=>{e.preventDefault();saveCompose()});
 document.getElementById('submit').addEventListener('click',submit);
 // Leaving with drafts not submitted asks first; with none, not.
 addEventListener('beforeunload',e=>{if(left().length){e.preventDefault();e.returnValue=''}});
 };
