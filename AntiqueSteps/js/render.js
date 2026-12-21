// ?order=original keeps git's file order in moved-code columns; check.sh uses it to measure what the greedy order saves.
const ORIGINAL_ORDER=new URLSearchParams(location.search).get('order')==='original';
// One diff as file boxes; files that code moves between sit side by side so a ribbon can join them.
// blobs: {path: blob id} of the files' new sides; their text in D.blobs fills in the lines git left out.
// generated: paths of generated files, shown collapsed and left out of move detection.
const diffset=(id,text,notes=[],blobs={},generated=[],olds={})=>{
 const files=parse(text),gen=f=>generated.includes(f.path),moves=findMoves(files.map(f=>gen(f)?{...f,rows:[]}:f));
 files.forEach(f=>gen(f)||markWords(f));
 if(!files.length)return '<p class="empty">No file changes.</p>';
 // g: hidden lines this row toggles, shown `where` (above or below) it
 const row=(f,fi,r,rid,ri,g,where)=>{
  const out=moves.find(m=>m.from[0]===fi&&m.from[1]===ri),inn=moves.find(m=>m.to[0]===fi&&m.to[1]===ri);
  const ns=r.k==='h'?[]:notes.filter(n=>n.file===f.path&&r[n.old?'o':'n']===n.line&&(n.shown=1));
  return (out?`<span class="tag">⇢ ${out.len} lines move to ${esc(out.dest)}</span>`:'')+(inn?`<span class="tag">⇢ ${inn.len} lines arrive from ${esc(files[inn.from[0]].path)}</span>`:'')+
  `<div class="row ${r.mv?'m ':''}${cls[r.k]}" id="${rid}"><span class="n">${r.o??''}</span><span class="n">${r.n??''}</span><span class="s">${sign[r.k]}</span>`+
  (g?`<pre class="gap" role="button" tabindex="0" aria-controls="${g.id}" aria-expanded="${g.open}">${esc(r.t)}${r.t?' · ':''}${g.n} hidden line${g.n>1?'s':''} ${where}</pre>`:`<pre>${code(r.t,r.k==='-'?runsOf(...(olds[f.path]??[]),r.o):runsOf(f.path,blobs[f.path],r.n),r.w)}</pre>`)+
  `<button aria-label="Comment on this line">+</button></div>`+ns.map(noteHtml).join('')};
 // Unchanged rows have ids from their new line number (-x12), so the diff's own rows keep theirs (-r5) when these show.
 // A deleted generated file is its name only: build.py cut its lines.
 const file=(f,fi)=>{if(gen(f)&&f.tag==='deleted')return `<div class="file"><h4>${esc(f.path)}<em>deleted</em><em>generated</em></h4></div>`;
  const p=`${id}-f${fi}`,lines=D.blobs[blobs[f.path]]?.replace(/\n$/,'').split('\n');let end=0,off=0,html='';
  // New lines a..b as context rows (old = new + off), hidden unless a note sits in them.
  const gap=(a,b)=>{if(!lines||a>b)return null;const rows=Array.from({length:b-a+1},(_,i)=>row(f,fi,{k:' ',t:lines[a+i-1],o:a+i+off,n:a+i},`${p}-x${a+i}`)).join('');
   const g={id:`${p}-g${a}`,n:b-a+1,open:rows.includes('class="note"')};g.html=`<div class="gaprows" id="${g.id}"${g.open?'':' hidden'}>${rows}</div>`;return g};
  f.rows.forEach((r,ri)=>{let g=null;
   if(r.k==='h'){// a zero-length side starts after its line, not on it
    const h=r.t.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/),ol=+(h[2]??1),nl=+(h[4]??1),os=+h[1]+!ol,ns=+h[3]+!nl;
    off=os-ns;g=gap(end+1,ns-1);end=ns+nl-1;off+=ol-nl}
   html+=(g?g.html:'')+row(f,fi,r,`${p}-r${ri}`,ri,g,'above')});
  const below=gap(end+1,lines?.length??0);
  if(below)html+=row(f,fi,{k:'h',t:''},`${p}-below`,-1,below,'below')+below.html;
  if(!gen(f))return `<div class="file"><h4>${esc(f.path)}<em>${f.tag}</em></h4><div class="code">${html}</div></div>`;
  const count=k=>f.rows.filter(r=>r.k===k).length,n=count('+')+count('-');
  return `<div class="file"><h4>${esc(f.path)}<em>${f.tag}</em><em>generated</em> <span class="counts">+${count('+')} −${count('-')}</span>
<button class="show-gen" aria-expanded="false" aria-controls="${p}-code">Show ${n} lines of generated diff</button></h4><div class="code" id="${p}-code" hidden>${html}</div></div>`};
 // Greedy, to keep arrows short: rank file pairs by lines moved between them; going down the ranking, a pair's files are
 // placed next to each other, or the unplaced one next to its placed partner. Unmoved files keep git's order above.
 const weight={};moves.forEach(m=>{const k=m.from[0]+' '+m.to[0];weight[k]=(weight[k]||0)+m.len});
 const linked=[];
 for(const [s,d] of Object.keys(weight).sort((a,b)=>weight[b]-weight[a]).map(k=>k.split(' ').map(Number))){
  const si=linked.indexOf(s),di=linked.indexOf(d);
  if(si<0&&di<0)linked.push(s,d);else if(di<0)linked.splice(si+1,0,d);else if(si<0)linked.splice(di,0,s)}
 const order=ORIGINAL_ORDER?[...files.keys()]:[...files.keys()].filter(i=>!linked.includes(i)).concat(linked);
 moves.forEach(m=>m.ids=[m.from,[m.from[0],m.from[1]+m.len-1],m.to,[m.to[0],m.to[1]+m.len-1]].map(([f,r])=>`${id}-f${f}-r${r}`));
 if(moves.length)sets.push({id,moves});
 return `<div class="diffset${moves.length?' moves':''}" id="${id}"><svg aria-hidden="true"></svg><div class="files">${order.map(i=>file(files[i],i)).join('')}</div></div>`};

const short=s=>s.slice(0,9);
// A pending node already says pending, so a state of 'pending' is not repeated.
const stateOf=n=>n.pending&&n.state==='pending'?'':n.state||'';
// Pending steps have no branch yet: a book in the diagram and a line in the catalogue, nothing to review.
const R=D.nodes.filter(n=>!n.pending);
document.getElementById('catalogue').innerHTML=D.nodes.map(n=>n.pending?`<li class="paper pending"><b><span class="mono">${n.id}</span> ${esc(n.title||'')}</b>
<div class="meta"><span class="state">${esc(stateOf(n))}</span> pending: no branch yet</div>${n.summary?`<p>${esc(n.summary)}</p>`:''}</li>`:`<li class="paper ${tone(n)}"><label><input type="checkbox" value="${n.id}"><span><span class="mono">${n.id}</span> ${esc(n.title||n.branch)}</span></label>
<div class="meta"><span class="state">${esc(n.state||'')}</span> <code>${esc(n.branch)}</code> <code>${short(n.tip)}</code> · ${n.commits.length} commit${n.commits.length===1?'':'s'}</div>${n.summary?`<p>${esc(n.summary)}</p>`:''}</li>`).join('');

document.getElementById('review').innerHTML=R.map(n=>{
 const notes=D.notes.filter(x=>x.node===n.id),all=diffset(`${n.id}-all`,n.diff,notes,n.files,n.generated,n.olds),loose=notes.filter(x=>!x.shown);
 return `<section class="node paper" id="node-${n.id}" aria-labelledby="h-${n.id}"><header><h2 id="h-${n.id}"><span class="spine">${n.id}</span>${esc(n.title||n.branch)}</h2>
<p class="mono" style="font-size:14px;overflow-wrap:anywhere">${esc(n.branch)} @ ${short(n.tip)} · on ${esc(n.base)} · ${esc(n.state||'')}${n.generated.length?` · ${n.generated.length} generated file${n.generated.length>1?'s':''} hidden`:''}</p>${n.summary?`<p>${esc(n.summary)}</p>`:''}</header>
<div class="node-body">${loose.length?`<div class="loose"><h3>Notes on lines outside this diff</h3>${loose.map(x=>noteHtml({...x,text:`${x.file} line ${x.line}: ${x.text}`})).join('')}</div>`:''}
<h3>Commits (${n.commits.length})</h3><ol class="commits">${n.commits.map(c=>`<li><details id="c-${n.id}-${c.sha.slice(0,12)}"><summary><code>${short(c.sha)}</code><span>${esc(c.subject)}</span><time>${esc(c.date)}</time></summary>${diffset(`${n.id}-${c.sha.slice(0,12)}`,c.diff,[],c.files,c.generated,c.olds)}</details></li>`).join('')||'<li class="empty">No commits of its own.</li>'}</ol>
<h3>All changes in ${n.id} against ${esc(n.base)}</h3>${all}</div></section>`}).join('');

