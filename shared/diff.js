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

// A run of deleted lines is a move when nearly all of them are added, in order, in another file.
const findMoves=files=>{const moves=[];
 files.forEach((f,fi)=>{let s=null;
  const end=i=>{if(s===null)return;const run=f.rows.slice(s,i);s=null;if(run.length<5)return;
   for(const [gi,g] of files.entries()){if(gi===fi)continue;
    const plus=g.rows.map(r=>r.k==='+'?r.t:null);const first=run.find(r=>r.t.trim().length>8);
    const at=plus.indexOf(first?.t);if(at<0)continue;
    let j=plus.indexOf(run[0].t,Math.max(0,at-run.indexOf(first)));if(j<0)j=at-run.indexOf(first);
    const hit=run.map((r,x)=>plus[j+x]===r.t),same=hit.filter(Boolean).length;
    if(same/run.length<.9)continue;
    // the move is the matched span: j can be -1 and j+run.length past g's last row when the run's ends are not in g
    const lo=hit.indexOf(true),span=run.slice(lo,hit.lastIndexOf(true)+1);j+=lo;
    span.forEach((r,x)=>{r.mv=1;if(plus[j+x]===r.t)g.rows[j+x].mv=1});
    moves.push({from:[fi,f.rows.indexOf(span[0])],to:[gi,j],len:span.length,dest:g.path});return}};
  f.rows.forEach((r,i)=>{if(r.k==='-'){if(s===null)s=i}else end(i)});end(f.rows.length)});
 return moves};
