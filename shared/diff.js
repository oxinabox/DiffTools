const parse=t=>{const files=[];let f,o=0,n=0;
 for(const l of t.split('\n')){
  if(l.startsWith('diff --git')){f={path:l.split(' b/')[1],tag:'edit',rows:[]};files.push(f);continue}
  if(!f||/^index /.test(l)||!f.rows.length&&/^(--- |\+\+\+ )/.test(l))continue;// the file's own headers, not a '-- x' or '++x' line
  if(l.startsWith('new file')){f.tag='new';continue}
  if(l.startsWith('deleted file')){f.tag='deleted';continue}
  const h=l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
  if(h){o=+h[1];n=+h[2];f.rows.push({k:'h',t:l});continue}
  const k=l[0],t=l.slice(1);
  if(k==='+')f.rows.push({k,t,n:n++});else if(k==='-')f.rows.push({k,t,o:o++});else if(k===' ')f.rows.push({k,t,o:o++,n:n++});
 }return files};

// Moved code: blocks of removed lines that another file adds, in order and letter for letter. A block goes on across an edit of up to 4 lines on
// either side when at least as many equal lines stand right before or after it, and stays one block while 3 in 4 lines of its shorter side are
// equal; only its equal lines are marked (r.mv) and counted (len). It is 5 lines or more, at least 3 of them equal and telling: not short, an import, or added more than 10 times.
// The biggest block goes first, and no line is in two. A block that its own file adds again, as big as elsewhere, has not moved, nor has a
// line of the comment that opens both files (a licence). from and to: [file index, first row, last row].
const findMoves=files=>{const R=[],F=[],S=[],at=new Map(),runs=[],runAt=new Map(),used=new Set(),top=new Set(),todo=[],moves=[];// R: every file's rows, a null after each file
 files.forEach((f,fi)=>{S.push(R.length);for(const r of [...f.rows,null]){R.push(r);F.push(fi)}
  // top: the comment and blank lines that open each side, when the diff shows it from its line 1 on (<!- and not its full form, which may not stand in a page's script;
  // #define, a CSS #id and a list's * at the start of a line are none)
  for(const [k,n] of [['-','o'],['+','n']]){const side=f.rows.filter(r=>r.k===k||r.k===' ');
   if(side[0]?.[n]===1)for(const r of side){if(!/^\s*(#(?!\w)|\/\/|\/\*|\s\*|--|;|%|<!-|$)/.test(r.t))break;top.add(r)}}});
 // at: where each telling line is added. The limit of 10 also keeps big diffs fast, as no line is compared with more places than that.
 R.forEach((r,j)=>{if(r?.k==='+'&&r.t.trim().length>8&&/[\p{L}\p{N}_]/u.test(r.t)&&!/^\s*(import|from|using|use|require|#?include|package)\b/.test(r.t))
  at.has(r.t)?at.get(r.t).push(j):at.set(r.t,[j])});
 for(const [t,js] of at)if(js.length>10)at.delete(t);
 const eq=(i,j)=>R[i]?.k==='-'&&R[j]?.k==='+'&&R[i].t===R[j].t,key=(i,j)=>i*R.length+j;
 // Every unbroken run of equal lines with a telling one in it, once: rows i.. are rows j.., n of them. runAt finds it by its telling pairs.
 R.forEach((r,i)=>{if(r?.k==='-')for(const j of [...at.get(r.t)??[]].sort((a,b)=>(F[b]===F[i])-(F[a]===F[i])))if(!runAt.has(key(i,j))){// its own file first
  let a=0,n=1;while(eq(i-a-1,j-a-1))a++;while(eq(i+n,j+n))n++;
  const run={i:i-a,j:j-a,n:n+a,in:[]};runs.push(run);for(let x=0;x<run.n;x++)if(at.has(R[run.i+x].t))runAt.set(key(run.i+x,run.j+x),run)}});
 // The run across the edit that starts at (i,j), downwards (d=1) or upwards (d=-1), and where it is reached.
 const hop=(i,j,d)=>{const open=(i,n)=>{for(;n--;i+=d)if(!R[i]||R[i].k==='h')return false;return true};
  for(let s=1;s<=8;s++)for(let a=Math.max(0,s-4);a<=Math.min(s,4);a++){const x=i+d*a,y=j+d*(s-a);let n=Math.max(a,s-a);
   if(!eq(x,y)||!at.has(R[x].t)||!open(i,a)||!open(j,s-a))continue;
   while(n&&eq(x+d*(n-1),y+d*(n-1)))n--;if(!n)return [runAt.get(key(x,y)),x,y]}};
 for(const a of runs){const down=hop(a.i+a.n,a.j+a.n,1),up=hop(a.i-1,a.j-1,-1);if(down)down[0].in.push([a,down[1],down[2]]);if(up)a.in.push([up[0],a.i,a.j])}
 // The longest chain of runs that ends in each run: best lines, coming from run `from`, entering this one at row x.
 // Each run is in one chain, the longest, so the work grows with the lines, however they repeat.
 for(const r of runs.sort((a,b)=>a.i+a.n-b.i-b.n)){r.best=r.n;r.x=r.i;
  for(const [a,x,y] of r.in){const best=a.best-Math.max(0,a.i+a.n-x,a.j+a.n-y)+r.i+r.n-x;if(best>r.best){r.best=best;r.from=a;r.x=x}}}
 // Pairs in parts, cut between two neighbours when cut(p,q,the part so far).
 const split=(c,cut)=>{const parts=[];c.forEach((p,x)=>{if(!x||cut(c[x-1],p,parts.at(-1)))parts.push([]);parts.at(-1).push(p)});return parts};
 const span=(p,q)=>Math.min(q[0]-p[0],q[1]-p[1])+1;
 // Files a block (its equal pairs [i,j]) under its size in todo, or, when it has too many edits, the parts that have not.
 const put=c=>{c=c.filter(p=>!p.every(i=>top.has(R[i])));
  if(c.filter(([i])=>at.has(R[i].t)).length<3||span(c[0],c.at(-1))<5)return;
  if(c.length<span(c[0],c.at(-1))*.75)split(c,(p,q,part)=>part.length+1<span(part[0],q)*.75).forEach(put);else(todo[c.length]??=[]).push(c)};
 for(let r of runs.sort((a,b)=>b.best-a.best)){const c=[];
  for(let x=Infinity,y=Infinity;r&&!r.done;x=r.x,y=r.j+r.x-r.i,r=r.from){r.done=1;for(let k=r.n-1;k>=r.x-r.i;k--)if(r.i+k<x&&r.j+k<y)c.push([r.i+k,r.j+k])}
  put(c.reverse())}
 const taken=(a,b)=>{for(;a<=b;a++)if(used.has(a))return true;return false};
 for(let n=todo.length-1;n>2;n--)for(const c of todo[n]??[]){const [i,j]=c[0],[x,y]=c.at(-1),fi=F[i],gi=F[j];
  if(taken(i,x)||taken(j,y)){// a bigger block has some of these lines: put back what is left
   split(c.filter(p=>!p.some(i=>used.has(i))),(p,q)=>taken(p[0],q[0])||taken(p[1],q[1])).forEach(put);continue}
  for(const i of c.flat()){used.add(i);if(fi!==gi)R[i].mv=1}
  if(fi!==gi)moves.push({from:[fi,i-S[fi],x-S[fi]],to:[gi,j-S[gi],y-S[gi]],len:n,dest:files[gi].path})}
 return moves.sort((a,b)=>a.from[0]-b.from[0]||a.from[1]-b.from[1])};
