// Read marks, the page's side (the pure rules are mark.js, the db's rows db.js): 'Mark as read' in the shown node's heading, a 'Viewed' box on every file of its whole diff, and how many
// files are viewed, there and under every book. A mark is private and written at once: it is no draft, Submit neither sends nor waits for it. The node's mark and the files' ticks do not
// touch each other. S.marks (store.js) is the db's rows plus what this tab's acknowledged writes made of them; paintMarks() mirrors it into the page.
const SIDES=Object.assign(Object.create(null),Object.fromEntries(R.map(n=>[n.id,sidesOf(n.diff,n.generated)])));
const mclicks=clicks(),byMark=l=>new Map(l.map(r=>[r.id,r])),ownMarks=acks((a,b)=>a.at===b.at,l=>set({marks:byMark(l)}));
const markNow=id=>id in mclicks.asked?mclicks.asked[id].rec:S.marks.get(id);
let markedAt=0;
// rec: the row to write, or null to take the mark off
const putMark=(id,rec,what)=>mclicks.ask(id,{rec},rec?`save the ${what}`:`remove the ${what}`,async()=>{
 const was=S.marks.get(id)??null;
 // a snapshot may show this tab's write before it is answered: when it fails, what was there before shows until the snapshots agree
 try{await DB.putMark(id,rec)}catch(e){ownMarks.took(id,was);throw e}
 ownMarks.took(id,rec&&{...rec,id})});
// A click takes off a mark that holds; one that is not there, or is stale, is made on what is shown now.
const toggleMark=(node,path)=>{if(S.ml!=='ok')return;
 const file=path!==undefined,r=markAt(markNow,node,path),now=file?SIDES[node][path]:{tips:{...tipsNow(node)}};   // a copy: the db takes only plain objects, and tipsNow's has no prototype
 const fresh=(file?fileState(r,now):nodeState(r,now.tips).state)==='fresh';
 return putMark(file?fileMark(node,path):nodeMark(node),fresh?null:{node,...(file&&{path}),...now,at:markedAt=Math.max(Date.now(),markedAt+1)},file?`viewed tick of ${path}`:`read mark of ${node}`)};
// Clicks whose write a republish cut off (writes.js): the new page writes them as they were made, so a tick made on an older version of a file shows as stale.
const keptMarks=()=>mclicks.unwritten((id,e)=>e.rec);
const rewriteMarks=()=>{if(!DB?.author)return;
 for(const [id,k] of mclicks.take())if(k===null?/^[nf]_/.test(id):markOk({...k,id})&&Object.hasOwn(NODES,k.node)&&id===(k.path===undefined?nodeMark(k.node):fileMark(k.node,k.path)))
  putMark(id,k&&Object.fromEntries(MFIELDS.filter(f=>f in k).map(f=>[f,k[f]])),'mark made before the page was republished')};
// Called once the db is there. skip(n) is told how many rows had a wrong shape.
const startMarks=(fail,skip)=>{if(!DB.author)return set({ml:'none'});
 DB.watchMarks((l,n)=>{skip(n);set({marks:byMark(ownMarks.snap(l)),ml:'ok'})},fail,()=>set({ml:'late'}));rewriteMarks()};
const paintMarks=()=>{
 const up=S.ml==='ok',meter=(e,g)=>{e.textContent=progressText(g,up);e.style.setProperty('--done',up&&g.m?g.n/g.m:0)};
 for(const n of R)meter(document.getElementById('prog-'+n.id),progress(n.id,SIDES[n.id],markNow));
 const btn=document.getElementById('readnode');if(!btn)return;
 const node=S.sel,{state,changes}=up?nodeState(markAt(markNow,node),tipsNow(node)):{state:'unset'};
 meter(document.getElementById('readprog'),progress(node,SIDES[node],markNow));
 btn.disabled=!up;btn.setAttribute('aria-pressed',{unset:'false',fresh:'true',stale:'mixed'}[state]);
 document.getElementById('readstate').textContent={unset:'',fresh:'Read.',stale:`Changed since you read it (${changes?.map(c=>c.id).join(', ')}).`}[state];
 document.getElementById('readnote').textContent=up?'':S.db==='none'?'Read marks need the database capability, and this page cannot reach it, so it cannot save them.':
  S.ml==='none'?'Read marks are private to you, and this page cannot tell who you are, so it cannot save them.':
  S.ml==='late'?'Your read marks could not be read, or not all of them, so they are not shown and none can be set yet.':'Loading your read marks...';
 for(const i of review.querySelectorAll('.viewed input')){const p=i.dataset.path,s=up?fileState(markAt(markNow,node,p),SIDES[node][p]):'unset',say=s==='stale'?'Changed since viewed':'Viewed';
  i.disabled=!up;i.checked=s==='fresh';i.indeterminate=s==='stale';i.nextElementSibling.textContent=say;i.setAttribute('aria-label',say+': '+p)}};
// Called once by ui.js, after it has made `review`.
const wireMarks=()=>{
 review.addEventListener('click',e=>{if(e.target.closest('#readnode'))toggleMark(S.sel)});
 review.addEventListener('change',e=>{if(e.target.matches('.viewed input'))toggleMark(S.sel,e.target.dataset.path)});
 // leaving while a mark is still being saved asks first, as it does for a draft (comments.js)
 addEventListener('beforeunload',e=>{if(Object.keys(mclicks.asked).length){e.preventDefault();e.returnValue=''}})};
