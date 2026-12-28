// The shown node as an HTML string (ui.js puts it in the page). `sets` lists the shown node's diffs that have moves, for ribbons.js.
const cls={'+':'a','-':'d',' ':'',h:'h'},sign={'+':'+','-':'−',' ':'',h:''};
const noteHtml=n=>`<aside class="note"><b>${esc(n.author||'Note')}:</b> ${esc(n.text)}</aside>`;
const sets=[];
// The syntax runs build.py made for a file text (a path and a blob id) at line number `line`, or null.
const synLines=Object.create(null);
const runsOf=(path,blob,line)=>{const runs=Object.hasOwn(D.syntax,path)&&Object.hasOwn(D.syntax[path],blob)&&D.syntax[path][blob];
 return runs&&line?(synLines[path+'\n'+blob]??=runs.split('\n'))[line-1]:null};
// The button that comments on a whole node, file or commit (comments.js finds what it is of in its data-*, and puts the comments under its heading).
const wide=(id,{node,commit},path)=>{const scope=path!==undefined?'file':commit?'commit':'node',name={node,file:path+(commit?` in commit ${short(commit)}`:''),commit:commit&&short(commit)}[scope];
 return `<button type="button" class="add wide" id="${id}" data-scope="${scope}"${commit?` data-commit="${commit}"`:''}${path!==undefined?` data-path="${esc(path)}"`:''} aria-label="Comment on ${scope} ${esc(name)}"><span>Comment on ${scope}</span></button>`};
// One diff as file boxes; files that code moves between sit side by side so a ribbon can join them.
// blobs: {path: blob id} of the files' new sides; their text in D.blobs fills in the lines git left out.
// generated: paths of generated files, shown collapsed and left out of move detection.
// widths: {path: ch} each box's preferred width from build.py (layout.py); the box's CSS flexes around it.
// at: {node, tip, commit}: what the diff is of (a node's whole diff, or one commit's), which its comments name (comments.js).
const diffset=(id,text,notes=[],blobs={},generated=[],olds={},widths={},at={})=>{
 const files=parse(text),gen=f=>generated.includes(f.path),moves=findMoves(files.map(f=>gen(f)?{...f,rows:[]}:f));
 files.forEach(f=>gen(f)||markWords(f));
 if(!files.length)return '<p class="empty">No file changes.</p>';
 // g: hidden lines this row toggles, shown `where` (above or below) it
 const row=(f,fi,r,rid,ri,g,where)=>{
  const out=moves.find(m=>m.from[0]===fi&&m.from[1]===ri),inn=moves.find(m=>m.to[0]===fi&&m.to[1]===ri);
  const ns=r.k==='h'?[]:notes.filter(n=>n.file===f.path&&r[n.old?'o':'n']===n.line&&(n.shown=1));
  return (out?`<span class="tag">⇢ ${out.len} lines move to ${esc(out.dest)}</span>`:'')+(inn?`<span class="tag">⇢ ${inn.len} lines arrive from ${esc(files[inn.from[0]].path)}</span>`:'')+
  `<div class="row ${r.mv?'m ':''}${cls[r.k]}" id="${rid}"${r.k==='h'?'':` data-path="${esc(f.path)}" data-side="${r.k==='-'?'old':'new'}" data-line="${r.k==='-'?r.o:r.n}"`}><span class="n">${r.o??''}</span><span class="n">${r.n??''}</span><span class="s">${sign[r.k]}</span>`+
  (g?`<pre class="gap" role="button" tabindex="0" aria-controls="${g.id}" aria-expanded="${g.open}">${esc(r.t)}${r.t?' · ':''}${g.n} hidden line${g.n>1?'s':''} ${where}</pre>`:`<pre>${code(r.t,r.k==='-'?runsOf(...(olds[f.path]??[]),r.o):runsOf(f.path,blobs[f.path],r.n),r.w)}</pre>`)+
  (r.k==='h'?'':`<button class="add" aria-label="Comment on ${{'+':'added','-':'removed',' ':'unchanged'}[r.k]} line ${r.k==='-'?r.o:r.n} of ${esc(f.path)}">+</button>`)+`</div>`+ns.map(noteHtml).join('')};
 // Unchanged rows have ids from their new line number (-x12), so the diff's own rows keep theirs (-r5) when these show.
 // A deleted generated file is its name only: build.py cut its lines.
 // last: a file that changed type (a link that became a file) is two boxes with one path; a comment on the file goes to the last, the file as it is now, so only that has the button.
 const last=new Map(files.map((f,i)=>[f.path,i]));
 const file=(f,fi)=>{const box=`<div class="file" style="--w:${widths[f.path]}ch">`,p=`${id}-f${fi}`,head=(h4,more='')=>`${box}<div class="fhead">${h4}${last.get(f.path)===fi?wide(p+'-w',at,f.path):''}${more}</div>`;
  if(gen(f)&&f.tag==='deleted')return head(`<h4>${esc(f.path)}<em>deleted</em><em>generated</em></h4>`)+'</div>';
  const lines=D.blobs[blobs[f.path]]?.replace(/\n$/,'').split('\n');let html='';
  // A gap's lines as context rows, hidden unless a note sits in them.
  const open=g=>{const rows=Array.from({length:g.b-g.a+1},(_,i)=>row(f,fi,{k:' ',t:lines[g.a+i-1],o:g.a+i+g.off,n:g.a+i},`${p}-x${g.a+i}`)).join('');
   g.id=`${p}-g${g.a}`;g.n=g.b-g.a+1;g.open=rows.includes('class="note"');
   g.html=`<div class="gaprows" id="${g.id}"${g.open?'':' hidden'}>${rows}</div>`;return [g.before,g]};
  const gaps=new Map((lines?hunkGaps(f.rows,lines.length):[]).map(open));
  f.rows.forEach((r,ri)=>{const g=gaps.get(ri);html+=(g?g.html:'')+row(f,fi,r,`${p}-r${ri}`,ri,g,'above')});
  const below=gaps.get(f.rows.length);
  if(below)html+=row(f,fi,{k:'h',t:''},`${p}-below`,-1,below,'below')+below.html;
  const name=`<h4>${esc(f.path)}<em>${f.tag}</em></h4>`;   // beside the heading, not in it, so the heading's name is the file's
  if(!gen(f))return `${head(name,at.commit?'':`<label class="viewed"><input type="checkbox" data-path="${esc(f.path)}" disabled><span>Viewed</span></label>`)}<div class="code">${html}</div></div>`;
  const count=k=>f.rows.filter(r=>r.k===k).length,n=count('+')+count('-');
  return `${head(`<h4>${esc(f.path)}<em>${f.tag}</em><em>generated</em> <span class="counts">+${count('+')} −${count('-')}</span>
<button class="show-gen" aria-expanded="false" aria-controls="${p}-code">Show ${n} lines of generated diff</button></h4>`)}<div class="code" id="${p}-code" hidden>${html}</div></div>`};
 moves.forEach(m=>m.ids=[m.from,[m.from[0],m.from[1]+m.len-1],m.to,[m.to[0],m.to[1]+m.len-1]].map(([f,r])=>`${id}-f${f}-r${r}`));
 if(moves.length)sets.push({id,moves});
 // A file that code moves between, linked to the file after it but not the one before, starts a new row, so each pair (or chain) sits side by side, not split across rows; a file that is only a piece of a split goes on the row it finds.
 // shortcut: a chain wider than one row still wraps, and its ribbon then runs through the gutter behind other boxes; upgrade by routing through the row gaps.
 const order=fileOrder(files.length,moves,ORIGINAL_ORDER),link=new Set(moves.flatMap(m=>[m.from[0]+' '+m.to[0],m.to[0]+' '+m.from[0]])),
  breaks=new Set(ORIGINAL_ORDER?[]:order.filter((i,k)=>k&&moves.some(m=>m.from[0]===i||m.to[0]===i)&&!link.has(order[k-1]+' '+i)&&link.has(i+' '+order[k+1])));
 return `<div class="diffset${moves.length?' moves':''}" id="${id}" data-node="${at.node}" data-tip="${at.tip}"${at.commit?` data-commit="${at.commit}"`:''}><svg aria-hidden="true"></svg><div class="files">${order.map(i=>(breaks.has(i)?'<div class="brk"></div>':'')+file(files[i],i)).join('')}</div></div>`};

const commitId=(n,c)=>`c-${n.id}-${c.sha.slice(0,12)}`;
// Only the node asked for is built, so the other nodes' diffs cost the page nothing. Switching rebuilds, and drops the old node's ribbons.
const nodeHtml=n=>{sets.length=0;
 const notes=D.notes.filter(x=>x.node===n.id),all=diffset(`${n.id}-all`,n.diff,notes,n.files,n.generated,n.olds,n.widths,{node:n.id,tip:n.tip}),loose=notes.filter(x=>!x.shown);
 return `<section class="node paper" id="node-${n.id}" aria-labelledby="h-${n.id}"><header><h2 id="h-${n.id}"><span class="spine">${n.id}</span>${esc(n.title||n.branch)}</h2>
<p class="mono" style="font-size:14px;overflow-wrap:anywhere">${esc(n.branch)} @ ${short(n.tip)} · on ${esc(n.base)}${n.state?` · agent says: ${esc(n.state)}`:''}${n.generated.length?` · ${n.generated.length} generated file${n.generated.length>1?'s':''} hidden`:''}</p>${n.summary?`<p>${esc(n.summary)}</p>`:''}${n.also.length?`<p id="also" style="overflow-wrap:anywhere">${n.also.map(([b,k])=>`${k} of these ${n.commits.length} commits ${k===1?'seems':'seem'} to be in ${esc(b)} too`).join('; ')}, with another id. So some of the changes below may not be this branch's own. A rebase of ${esc(n.branch)} leaves those commits out: check the result.</p>`:''}
<div class="read"><button type="button" id="readnode" aria-pressed="false" aria-describedby="readstate" disabled>Mark as read</button>${wide(`w-${n.id}`,{node:n.id})}<span id="readstate" role="status"></span><span class="prog" id="readprog"></span><span id="readnote"></span></div></header>
<div class="node-body"><div class="verdict" id="verdict"><h3 id="vh">Verdict on ${n.id}</h3><div class="vrow"><div class="vbtns" role="group" aria-labelledby="vh"><button type="button" data-v="approve">Approve</button><button type="button" data-v="changes">Changes</button><button type="button" data-v="comment">Comment</button></div>
<label class="vblock"><input type="checkbox" id="vblock"> Blocking</label></div><p class="vstate" id="vstate" role="status"></p><div class="vacts"><button type="button" id="vconfirm" hidden>Confirm again</button><button type="button" id="vclear" hidden>Discard draft</button></div></div>${loose.length?`<div class="loose"><h3>Notes on lines outside this diff</h3>${loose.map(x=>noteHtml({...x,text:`${x.file} line ${x.line}: ${x.text}`})).join('')}</div>`:''}
<div class="outdated" id="outdated" hidden></div>
<h3>Commits (${n.commits.length})</h3><ol class="commits">${n.commits.map(c=>`<li>${wide(commitId(n,c)+'-w',{node:n.id,commit:c.sha})}<details id="${commitId(n,c)}"><summary><code>${short(c.sha)}</code><span>${esc(c.subject)}</span><time>${esc(c.date)}</time></summary>${diffset(`${n.id}-${c.sha.slice(0,12)}`,c.diff,[],c.files,c.generated,c.olds,c.widths,{node:n.id,tip:c.sha,commit:c.sha})}</details></li>`).join('')||'<li class="empty">No commits of its own.</li>'}</ol>
<h3>All changes in ${n.id} against ${esc(n.base)}</h3>${all}</div></section>`};
