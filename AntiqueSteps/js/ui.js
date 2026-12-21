const dg=document.getElementById('diagram'),review=document.getElementById('review');
document.getElementById('title').textContent=D.title;document.getElementById('intro').textContent=D.intro;
document.getElementById('catalogue').innerHTML=catalogueHtml();review.innerHTML=reviewHtml();diagram(dg);
// Selection lives in the checkboxes; it and the open commits survive a republish through the viewer's hot snapshot.
const boxes=[...document.querySelectorAll('#catalogue input')];
const apply=()=>{const sel=new Set(boxes.filter(b=>b.checked).map(b=>b.value));
 for(const n of R){const bk=document.getElementById('book-'+n.id);document.getElementById('node-'+n.id).hidden=!sel.has(n.id);bk.classList.toggle('off',!sel.has(n.id));bk.setAttribute('aria-checked',sel.has(n.id))}
 document.getElementById('none').hidden=sel.size>0;draw()};
document.getElementById('catalogue').addEventListener('change',apply);
// A book in the diagram is a second tick box for its node.
const toggle=g=>{const b=boxes.find(b=>'book-'+b.value===g.id);b.checked=!b.checked;apply()};
dg.addEventListener('click',e=>{const g=e.target.closest('.book:not(.pending)');if(g)toggle(g)});
dg.addEventListener('keydown',e=>{const g=e.target.closest('.book:not(.pending)');if(g&&(e.key===' '||e.key==='Enter')){e.preventDefault();toggle(g)}});
const start=s=>{const sel=new Set(s.sel??D.selected);boxes.forEach(b=>b.checked=sel.has(b.value));
 (s.open??[]).forEach(id=>{const e=document.getElementById(id);if(e)e.open=true});apply()};
const hot=window.claude?.hot;
hot?.snapshot?.(()=>({sel:boxes.filter(b=>b.checked).map(b=>b.value),open:[...document.querySelectorAll('details[open]')].map(e=>e.id)}));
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
