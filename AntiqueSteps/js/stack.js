// Where the stack diagram puts things: a column per depth, the base ref first, each branch a book of W x H (a fixed size, so the
// books' text is clamped to it by CSS).
// layout(nodes, mainLen) -> {depth, pos: {id: {x, y}} ('' is the base), BW (the base's width), w, h, lane, edge(a, b)}.
// edge(a, b) is the path data from a's right side (a is '' for the base) to b's left side; one that skips a column runs
// along a lane below the rows (and the last row's progress labels), so it never crosses a book.
const W=196,H=164,GX=40,GY=34,SEAL_X=84,SEAL_Y=40;   // SEAL_*: where a verdict's seal (70px) sits from the book's right and bottom edge (diagram.js)
const layout=(nodes,mainLen)=>{
 const byId=Object.assign(Object.create(null),Object.fromEntries(nodes.map(n=>[n.id,n]))),depth=Object.create(null);
 const d=n=>depth[n.id]??=n.parents?.length?Math.max(...n.parents.map(p=>d(byId[p])))+1:1;
 nodes.forEach(d);
 const cols=[[null]];nodes.forEach(n=>(cols[depth[n.id]]??=[]).push(n));
 const BW=Math.max(96,mainLen*7.4+24),rows=Math.max(...cols.map(c=>c.length)),pos=Object.create(null);
 cols.forEach((c,ci)=>c.forEach((n,ri)=>pos[n?n.id:'']={x:ci?BW+GX+(ci-1)*(W+GX):0,y:GY/2+((rows-c.length)/2+ri)*(H+GY)}));
 const lane=rows*(H+GY)+12,skips=nodes.some(n=>n.parents?.some(p=>depth[n.id]-depth[p]>1));
 const edge=(a,b)=>{const p=pos[a],q=pos[b],x1=p.x+(a?W:BW),y1=p.y+H/2,y2=q.y+H/2,xm=q.x-GX/2;
  return `M${x1} ${y1}${a&&depth[b]-depth[a]>1?`H${x1+GX/2}V${lane}`:''}H${xm}V${y2}H${q.x-2}`};
 return {depth,pos,BW,w:BW+(cols.length-1)*(W+GX),h:rows*(H+GY)+(skips?20:0),lane,edge}};
// The node to show: the first wish (a saved id, then --node's) that is one of `ids` (the nodes with a branch), else the first of them, else null.
const pickNode=(ids,...wishes)=>wishes.find(w=>ids.includes(w))??ids[0]??null;
