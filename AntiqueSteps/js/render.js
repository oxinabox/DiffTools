// The shown node as an HTML string (ui.js puts it in the page). `sets` lists the shown node's diffs that have moves, for ribbons.js.
const cls={'+':'a','-':'d',' ':'',h:'h'},sign={'+':'+','-':'−',' ':'',h:''};
const noteHtml=n=>`<aside class="note"><b>${esc(n.author||'Note')}:</b> ${esc(n.text)}</aside>`;
const sets=[];
// The syntax runs build.py made for a file text (a path and a blob id) at line number `line`, or null.
const synLines=Object.create(null);
const runsOf=(path,blob,line)=>{const runs=entry(entry(D.syntax,path)??{},blob);
 return runs&&line?(synLines[path+'\n'+blob]??=runs.split('\n'))[line-1]:null};
// A changed picture: Before and After, or the only side there is. D.pictures has a blob's file and size, or why it is left out; a blob that is not in it is no picture.
// --shape is kept whatever the browser makes of the file (it turns a rotated photo), so nothing moves under the reader or the ribbons when it loads; HIGHEST is the most it takes before it is pressed (ui.js).
const HIGHEST=420;
const bytes=n=>n<1e3?`${n} bytes`:n<1e6?`${Math.round(n/1e3)} kB`:`${(n/1e6).toFixed(1)} MB`;
const figure=(label,alt,blob)=>{const p=D.pictures[blob],k=p?.src&&Math.min(1,HIGHEST/p.h);
 return `<figure><figcaption>${esc(label)}${k?` · ${p.w} × ${p.h} px · ${bytes(p.size)}</figcaption><button type="button" class="pic" aria-pressed="false" title="Full size"><img src="${p.src}" style="--fit:${Math.ceil(p.w*k)}px;--shape:${p.w}/${p.h}" alt="${esc(alt)}" loading="lazy"></button>`
  :`</figcaption><p class="empty">${p?esc(p.why):'This side is not a picture that the page can show.'}</p>`}</figure>`};
const picture=(f,[old,now])=>{const path=f.path,was=f['rename from']??f['copy from'];return `<div class="pics">${old===now?figure(noRows(f).slice(0,-1),path,now)
 :(old?figure(was?`Before, ${was}`:'Before',`${was??path}, before`,old):'')+(now?figure(was?`After, ${path}`:'After',`${path}, after`,now):'')}</div>`};
// One diff as file boxes; files that code moves between sit side by side so a ribbon can join them.
// blobs: {path: blob id} of the files' new sides; their lines (D.blobs, linesOf) fill in what git left out.
// generated: paths of generated files, shown collapsed. A move into or out of one is never drawn: it is only counted on its folded line and named inside its box.
// A file that changes its type (symlink to file) is two files with one path: the deleted one has only an old side, the new one only a new side. So these two are by the file's number:
// widths: [ch] each box's preferred width from build.py (layout.py); the box's CSS flexes around it.
// pics: {number: [old blob, new blob]} of the changed pictures.
// at: {node, tip, commit}: what the diff is of (a node's whole diff, or one commit's), which its comments name (comments.js).
const diffset=(id,text,notes=[],blobs={},generated=[],olds={},widths=[],at={},pics={})=>{
 const files=parse(text),gen=f=>generated.includes(f.path),moves=findMoves(files.map(f=>gen(f)?{...f,rows:[]}:f)),
  // on copies of the rows, since findMoves marks them
  genMoves=generated.length?findMoves(files.map(f=>({...f,rows:f.rows.map(r=>({...r}))}))).filter(m=>gen(files[m.from[0]])||gen(files[m.to[0]])):[];
 files.forEach(f=>gen(f)||markWords(f));
 if(!files.length)return '<p class="empty">No file changes.</p>';
 // g: hidden lines this row toggles, shown `where` (above or below) it
 const row=(f,fi,r,rid,ri,g,where)=>{
  const own=gen(f)?genMoves:moves,out=own.find(m=>m.from[0]===fi&&m.from[1]===ri),inn=own.find(m=>m.to[0]===fi&&m.to[1]===ri);
  const ns=r.k==='h'?[]:notes.filter(n=>n.file===f.path&&r[n.old?'o':'n']===n.line&&(n.shown=1));
  return (out?`<span class="tag">⇢ ${out.len} lines move to ${esc(out.dest)}${indentNote(out)}</span>`:'')+(inn?`<span class="tag">⇢ ${inn.len} lines arrive from ${esc(files[inn.from[0]].path)}${indentNote(inn)}</span>`:'')+
  `<div class="row ${r.mv?'m ':''}${cls[r.k]}" id="${rid}"${r.k==='h'?'':` data-path="${esc(f.path)}" data-side="${r.k==='-'?'old':'new'}" data-line="${r.k==='-'?r.o:r.n}"`}><span class="n">${r.o??''}</span><span class="n">${r.n??''}</span><span class="s">${sign[r.k]}</span>`+
  (g?`<pre class="gap" role="button" tabindex="0" aria-controls="${g.id}" aria-expanded="${g.open}">${code(r.t)}${r.t?' · ':''}${g.n} hidden line${g.n>1?'s':''} ${where}</pre>`:`<pre>${code(r.t,r.k==='-'?runsOf(...(entry(olds,f.path)??[]),r.o):runsOf(f.path,entry(blobs,f.path),r.n),r.w)}</pre>`)+
  (r.k==='h'?'':`<button class="add" aria-label="Comment on ${{'+':'added','-':'removed',' ':'unchanged'}[r.k]} line ${r.k==='-'?r.o:r.n} of ${esc(f.path)}">+</button>`)+`</div>`+ns.map(noteHtml).join('')};
 // Unchanged rows have ids from their new line number (-x12), so the diff's own rows keep theirs (-r5) when these show.
 // A deleted generated file is its name only: build.py cut its lines. A file with rows always shows them.
 const file=(f,fi)=>{const box=`<div class="file" style="--w:${widths[fi]}ch">`,mode=modeToo(f)&&` <span class="counts">${modeToo(f)}</span>`;
  if(!f.rows.length&&gen(f)&&f.tag==='deleted')return `${box}<h4>${esc(f.path)}<em>deleted</em><em>generated</em></h4></div>`;
  if(!f.rows.length)return `${box}<h4>${esc(f.path)}<em>${f.tag}</em>${gen(f)?'<em>generated</em>':''}${mode}</h4>${pics[fi]?picture(f,pics[fi]):`<p class="empty">${esc(noRows(f))}</p>`}</div>`;
  const p=`${id}-f${fi}`,runs=f.tag!=='deleted'&&entry(D.blobs,entry(blobs,f.path)),lines=runs&&linesOf(D.lines,runs);let html='';
  // A gap's lines as context rows, hidden unless a note sits in them.
  const open=g=>{const rows=Array.from({length:g.b-g.a+1},(_,i)=>row(f,fi,{k:' ',t:lines[g.a+i-1],o:g.a+i+g.off,n:g.a+i},`${p}-x${g.a+i}`)).join('');
   g.id=`${p}-g${g.a}`;g.n=g.b-g.a+1;g.open=rows.includes('class="note"');
   g.html=`<div class="gaprows" id="${g.id}"${g.open?'':' hidden'}>${rows}</div>`;return [g.before,g]};
  const gaps=new Map((lines?hunkGaps(f.rows,lines.length):[]).map(open));
  f.rows.forEach((r,ri)=>{const g=gaps.get(ri);html+=(g?g.html:'')+row(f,fi,r,`${p}-r${ri}`,ri,g,'above')});
  const below=gaps.get(f.rows.length);
  if(below)html+=row(f,fi,{k:'h',t:''},`${p}-below`,-1,below,'below')+below.html;
  if(!gen(f))return `${box}<h4>${esc(f.path)}<em>${f.tag}</em>${mode}</h4><div class="code">${html}</div></div>`;
  const count=k=>f.rows.filter(r=>r.k===k).length,n=count('+')+count('-'),
   held=[[html.split('<aside class="note"').length-1,'note'],[genMoves.filter(m=>m.from[0]===fi||m.to[0]===fi).length,'move']].filter(([k])=>k).map(([k,what])=>`${k} ${what}${k>1?'s':''}`).join(', ');
  return `${box}<h4>${esc(f.path)}<em>${f.tag}</em><em>generated</em>${mode} <span class="counts">+${count('+')} −${count('-')}</span>${held&&` ${held} inside`}
<button class="show-gen" aria-expanded="false" aria-controls="${p}-code">Show ${n} lines of generated diff</button></h4><div class="code" id="${p}-code" hidden>${html}</div></div>`};
 moves.forEach(m=>m.ids=[m.from,m.to].flatMap(([f,...ends])=>ends.map(r=>`${id}-f${f}-r${r}`)));
 if(moves.length)sets.push({id,moves});
 // A file that code moves between, linked to the file after it but not the one before, starts a new row, so each pair (or chain) sits side by side, not split across rows; a file that is only a piece of a split goes on the row it finds.
 // shortcut: a chain wider than one row still wraps, and its ribbon then runs through the gutter behind other boxes; upgrade by routing through the row gaps.
 const order=fileOrder(files.length,moves,ORIGINAL_ORDER),link=new Set(moves.flatMap(m=>[m.from[0]+' '+m.to[0],m.to[0]+' '+m.from[0]])),
  breaks=new Set(ORIGINAL_ORDER?[]:order.filter((i,k)=>k&&moves.some(m=>m.from[0]===i||m.to[0]===i)&&!link.has(order[k-1]+' '+i)&&link.has(i+' '+order[k+1])));
 return `<div class="diffset${moves.length?' moves':''}" id="${id}" data-node="${at.node}" data-tip="${at.tip}"${at.commit?` data-commit="${at.commit}"`:''}><svg aria-hidden="true"></svg><div class="files">${order.map(i=>(breaks.has(i)?'<div class="brk"></div>':'')+file(files[i],i)).join('')}</div></div>`};

// The shown node's description goes in once the node is in the page, parsed by itself: someone else wrote it, and joined into the node's markup, tags nested badly enough
// would stay open past its box, with the page's own buttons inside its link.
const fillDesc=n=>{const box=document.querySelector('.desc>div');if(box)box.innerHTML=n.desc};
const commitId=(n,c)=>`c-${n.id}-${c.sha.slice(0,12)}`;
// Only the node asked for is built, so the other nodes' diffs cost the page nothing. Switching rebuilds, and drops the old node's ribbons.
const nodeHtml=n=>{sets.length=0;
 const notes=D.notes.filter(x=>x.node===n.id),all=diffset(`${n.id}-all`,n.diff,notes,n.files,n.generated,n.olds,n.widths,{node:n.id,tip:n.tip},n.pics),loose=notes.filter(x=>!x.shown);
 return `<section class="node paper" id="node-${n.id}" aria-labelledby="h-${n.id}"><header><h2 id="h-${n.id}"><span class="spine">${n.id}</span>${esc(n.title||n.branch)}</h2>
<p class="mono" style="font-size:14px;overflow-wrap:anywhere">${esc(n.branch)} @ ${short(n.tip)} · on ${esc(n.base)}${n.state?` · agent says: ${esc(n.state)}`:''}${n.generated.length?` · ${n.generated.length} generated file${n.generated.length>1?'s':''} hidden`:''}</p>${n.summary?`<p>${esc(n.summary)}</p>`:''}</header>
<div class="node-body">${n.desc?`<div class="desc"><h3>Description</h3><div></div></div>`:''}<div class="verdict" id="verdict"><h3 id="vh">Verdict on ${n.id}</h3><div class="vrow"><div class="vbtns" role="group" aria-labelledby="vh"><button type="button" data-v="approve">Approve</button><button type="button" data-v="changes">Changes</button><button type="button" data-v="comment">Comment</button></div>
<label class="vblock"><input type="checkbox" id="vblock"> Blocking</label></div><p class="vstate" id="vstate" role="status"></p><div class="vacts"><button type="button" id="vconfirm" hidden>Confirm again</button><button type="button" id="vclear" hidden>Discard draft</button></div></div>${loose.length?`<div class="loose"><h3>Notes on lines outside this diff</h3>${loose.map(x=>noteHtml({...x,text:`${x.file} line ${x.line}: ${x.text}`})).join('')}</div>`:''}
<div class="outdated" id="outdated" hidden></div>
<h3>Commits (${n.commits.length})</h3><ol class="commits">${n.commits.map(c=>`<li><details id="${commitId(n,c)}"><summary><code>${short(c.sha)}</code><span>${esc(c.subject)}</span><time>${esc(c.date)}</time></summary>${diffset(`${n.id}-${c.sha.slice(0,12)}`,c.diff,[],c.files,c.generated,c.olds,c.widths,{node:n.id,tip:c.sha,commit:c.sha},c.pics)}</details></li>`).join('')||'<li class="empty">No commits of its own.</li>'}</ol>
<h3>All changes in ${n.id} against ${esc(n.base)}</h3>${all}</div></section>`};
