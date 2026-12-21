// Stack diagram: a column per depth, the base ref first; each branch a leather-bound book on a shelf.
const W=150,H=66,GX=60,GY=34,depth=Object.create(null);
const d=n=>depth[n.id]??=n.parents?.length?Math.max(...n.parents.map(p=>d(byId[p])))+1:1;
D.nodes.forEach(d);
const cols=[[null]];D.nodes.forEach(n=>(cols[depth[n.id]]??=[]).push(n));
const BW=Math.max(W,D.main.length*7.4+24),rows=Math.max(...cols.map(c=>c.length)),pos=Object.create(null);
cols.forEach((c,ci)=>c.forEach((n,ri)=>pos[n?n.id:'']={x:ci?BW+GX+(ci-1)*(W+GX):0,y:GY/2+((rows-c.length)/2+ri)*(H+GY)}));
// An edge that skips a column runs along a lane below the rows, so it never crosses a book.
const lane=rows*(H+GY)+4,skips=D.nodes.some(n=>n.parents?.some(p=>depth[n.id]-depth[p]>1));
const w=BW+(cols.length-1)*(W+GX),h=rows*(H+GY)+(skips?12:0);
const edge=(a,b)=>{const p=pos[a],q=pos[b],x1=p.x+(a?W:BW),y1=p.y+H/2,y2=q.y+H/2,xm=q.x-GX/2;
 return `<path class="edge" d="M${x1} ${y1}${a&&depth[b]-depth[a]>1?`H${x1+GX/2}V${lane}`:''}H${xm}V${y2}H${q.x-2}" marker-end="url(#ah)"/>`};
const dg=document.getElementById('diagram');
dg.setAttribute('viewBox',`0 0 ${w} ${h}`);dg.setAttribute('width',w);dg.setAttribute('height',h);
dg.setAttribute('aria-label',D.nodes.map(n=>`${n.id} (${[n.pending&&'pending',stateOf(n)].filter(Boolean).join(', ')||'no state'}) ${n.parents?.length?'builds on '+n.parents.join(' and '):'starts from '+D.main}`).join('; '));
dg.innerHTML=`<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="arrow" d="M0 0L10 5L0 10z"/></marker>
<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d5a1d"/><stop offset=".45" stop-color="#f3dc94"/><stop offset=".6" stop-color="#c9a24a"/><stop offset="1" stop-color="#7d5a1d"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="plank" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8703a"/><stop offset="1" stop-color="#3a2210"/></linearGradient></defs>`+
 D.nodes.flatMap(n=>n.parents?.length?n.parents.map(p=>edge(p,n.id)):[edge('',n.id)]).join('')+
 `<g class="base"><rect x="0" y="${pos[''].y+H/2-22}" width="${BW}" height="44" rx="4"/><text class="t3" x="${BW/2}" y="${pos[''].y+H/2-4}">base</text><text class="t2" x="${BW/2}" y="${pos[''].y+H/2+13}">${esc(D.main)}</text></g>`+
 D.nodes.map(n=>{const {x,y}=pos[n.id],c=x+W/2;return (n.pending?`<g class="book pending" id="book-${n.id}"><title>${esc(n.title||'')} (pending)</title>`:
 `<g class="book ${tone(n)}" id="book-${n.id}" tabindex="0" role="checkbox" aria-checked="false" aria-label="${n.id} ${esc(n.title||n.branch)}"><title>${esc(n.title||n.branch)}</title>`)+`
<rect class="ring" x="${x-8}" y="${y-6}" width="${W+16}" height="${H+19}" rx="7"/><rect class="plank" x="${x-6}" y="${y+H}" width="${W+12}" height="7" rx="1"/>
<rect class="cover" x="${x}" y="${y}" width="${W}" height="${H}" rx="5"/><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="5" fill="url(#sheen)"/><rect class="band" x="${x+10}" y="${y}" width="5" height="${H}"/><rect class="band" x="${x+W-15}" y="${y}" width="5" height="${H}"/>
<text class="t1" x="${c}" y="${y+23}">${esc(n.id)}</text><text class="t2" x="${c}" y="${y+40}">${n.pending?'pending':short(n.tip)}</text><text class="t3" x="${c}" y="${y+57}">${esc(stateOf(n))}</text></g>`}).join('');

