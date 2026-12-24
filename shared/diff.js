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

// Moved code: blocks of removed lines that another file adds, in order and letter for letter. A block goes on across an edit of up to 3 lines on
// either side when at least as many equal lines follow, and stays one block while 3 in 4 of its lines are equal; only its equal lines are marked
// (r.mv) and counted (len). It is 5 lines or more, at least 3 of them equal and telling: not short, an import, or added more than 10 times.
// The biggest block goes first, and no line is in two. A block that its own file adds again has not moved.
// from and to: [file index, first row, last row].
const findMoves=files=>{const R=[],F=[],S=[],at=new Map(),seen=new Set(),used=new Set(),todo=[],moves=[];// R: every file's rows, a null after each file
 files.forEach((f,fi)=>{S.push(R.length);for(const r of [...f.rows,null]){R.push(r);F.push(fi)}});
 // at: where each telling line is added. The limit of 10 also keeps big diffs fast, as no line is compared with more places than that.
 R.forEach((r,j)=>{if(r?.k==='+'&&r.t.trim().length>8&&/\w/.test(r.t)&&!/^\s*(import|from|using|use|require|#?include|package)\b/.test(r.t))
  at.has(r.t)?at.get(r.t).push(j):at.set(r.t,[j])});
 for(const [t,js] of at)if(js.length>10)at.delete(t);
 const eq=(i,j)=>R[i]?.k==='-'&&R[j]?.k==='+'&&R[i].t===R[j].t;
 // The equal pairs [i,j] from (i,j) on, downwards (d=1) or upwards (d=-1).
 const walk=(i,j,d)=>{const out=[],open=(i,n)=>{for(;n--;i+=d)if(!R[i]||R[i].k==='h')return false;return true};
  const hop=()=>{for(let s=1;s<=6;s++)for(let a=Math.max(0,s-3);a<=Math.min(s,3);a++){const x=i+d*a,y=j+d*(s-a);let n=Math.max(a,s-a);
   if(!eq(x,y)||!at.has(R[x].t)||!open(i,a)||!open(j,s-a))continue;
   while(n&&eq(x+d*(n-1),y+d*(n-1)))n--;if(!n)return [x,y]}};
  for(let to=[i,j];to;to=hop())for([i,j]=to;eq(i,j);i+=d,j+=d)out.push([i,j]);
  return out};
 // Pairs in parts, cut between two neighbours when cut(p,q).
 const split=(c,cut)=>{const parts=[];c.forEach((p,x)=>{if(!x||cut(c[x-1],p))parts.push([]);parts.at(-1).push(p)});return parts};
 // Files a block under its size in todo, or, when it has too many edits, its unbroken parts. Blank lines at its ends do not help it reach 5.
 const put=c=>{const spans=c=>[0,1].map(s=>c.at(-1)[s]-c[0][s]+1);
  if(c.filter(([i])=>at.has(R[i].t)).length<3||Math.min(...spans(c.filter(([i])=>R[i].t.trim())))<5)return;
  if(c.length<Math.max(...spans(c))*.75)split(c,(p,q)=>q[0]-p[0]>1||q[1]-p[1]>1).forEach(put);else(todo[c.length]??=[]).push(c)};
 R.forEach((r,i)=>{if(r?.k==='-')for(const j of [...at.get(r.t)??[]].sort((a,b)=>(F[b]===F[i])-(F[a]===F[i])))if(!seen.has(i*R.length+j)){// its own file first
  const c=[...walk(i,j,-1).reverse(),...walk(i,j,1).slice(1)];for(const [i,j] of c)seen.add(i*R.length+j);put(c)}});
 const taken=(a,b)=>{for(;a<=b;a++)if(used.has(a))return true;return false};
 for(let n=todo.length-1;n>2;n--)for(const c of todo[n]??[]){const [i,j]=c[0],[x,y]=c.at(-1),fi=F[i],gi=F[j];
  if(taken(i,x)||taken(j,y)){// a bigger block has some of these lines: put back what is left
   split(c.filter(p=>!p.some(i=>used.has(i))),(p,q)=>taken(p[0],q[0])||taken(p[1],q[1])).forEach(put);continue}
  for(const i of c.flat()){used.add(i);if(fi!==gi)R[i].mv=1}
  if(fi!==gi)moves.push({from:[fi,i-S[fi],x-S[fi]],to:[gi,j-S[gi],y-S[gi]],len:n,dest:files[gi].path})}
 return moves.sort((a,b)=>a.from[0]-b.from[0]||a.from[1]-b.from[1])};
