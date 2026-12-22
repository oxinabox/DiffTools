const dg=document.getElementById('diagram'),review=document.getElementById('review');
document.getElementById('title').textContent=D.title;document.getElementById('intro').textContent=D.intro;diagram(dg);
// The page mirrors S (store.js): the pressed book, the one built node and its open commits. Clicks and toggles only call set().
// Switching rebuilds the node; its open commits are kept in S, but hunks and generated files a reader expanded fold again.
let shown;
on(()=>{for(const n of R){const bk=document.getElementById('book-'+n.id);bk.classList.toggle('sel',n.id===S.sel);bk.setAttribute('aria-pressed',n.id===S.sel)}
 if(shown!==S.sel){review.innerHTML=S.sel?nodeHtml(byId[S.sel]):'';
  // a chosen book off-screen in the wide diagram: scroll the panel (only on a change of node, and not the window)
  const bk=document.getElementById('book-'+S.sel),p=dg.parentElement.getBoundingClientRect(),b=bk?.getBoundingClientRect();
  if(b)dg.parentElement.scrollLeft+=b.left<p.left?b.left-p.left-14:b.right>p.right?b.right-p.right+14:0}
 shown=S.sel;document.getElementById('none').hidden=!!S.sel;
 review.querySelectorAll('details').forEach(e=>e.open=S.open.includes(e.id));draw()});
// toggle does not bubble; only the built node's commits are in the page, so add or remove this one id and keep the others
review.addEventListener('toggle',e=>{const id=e.target.id,open=S.open.filter(x=>x!==id);set({open:e.target.open?[...open,id]:open})},true);
// A book selects its node; the selected book stays selected (a click on it changes nothing). Space and Enter click a button.
dg.addEventListener('click',e=>{const b=e.target.closest('button.book');if(b&&b.id.slice(5)!==S.sel)set({sel:b.id.slice(5)})});
// The theme picker: one option per css/themes file; S.theme is the page root's data-theme, and a change of the select only calls set().
const pick=document.getElementById('theme');
pick.innerHTML=D.themes.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');
on(()=>{document.documentElement.dataset.theme=S.theme;pick.value=S.theme});
pick.addEventListener('change',()=>set({theme:pick.value}));

// The saved selection if that node still exists, else --node's, else the first with a branch; the saved theme if its file still exists, else the stack's.
const start=s=>{const known=new Set(R.flatMap(n=>n.commits.map(c=>commitId(n,c))));
 set({theme:pickNode(D.themes.map(t=>t.id),s.theme,D.theme),sel:pickNode(R.map(n=>n.id),s.sel,D.selected),open:(s.open??[]).filter(id=>known.has(id))})};
const hot=window.claude?.hot;
hot?.snapshot?.(snapshot);
hot?.ready?hot.ready(start):start(hot?.data??{});

// A hunk header (or the row after the last hunk) shows or hides the unchanged lines git left out there.
const reveal=g=>{const w=document.getElementById(g.getAttribute('aria-controls'));w.hidden=!w.hidden;g.setAttribute('aria-expanded',!w.hidden);draw()};
review.addEventListener('click',e=>{const g=e.target.closest('pre.gap');if(g)reveal(g)});
// A generated file's diff stays folded until asked for.
review.addEventListener('click',e=>{const b=e.target.closest('.show-gen');if(!b)return;const c=document.getElementById(b.getAttribute('aria-controls'));
 c.hidden=!c.hidden;b.setAttribute('aria-expanded',!c.hidden);b.textContent=b.textContent.replace(/^\w+/,c.hidden?'Show':'Hide');draw()});
review.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&e.target.matches('pre.gap')){e.preventDefault();reveal(e.target)}});

const cm=window.claude?.use?.('comments');
review.addEventListener('click',async e=>{
 const b=e.target.closest('.row button');if(!b)return;
 const c=await cm;
 if(!c){document.getElementById('tip').textContent='Commenting isn\'t available in this view. Use the Comment button at the top of the page instead.';return}
 try{await c.openComposer({element:b.closest('.row')})}catch{document.getElementById('tip').textContent='Couldn\'t open the comment box. Try the Comment button at the top of the page.'}
});
