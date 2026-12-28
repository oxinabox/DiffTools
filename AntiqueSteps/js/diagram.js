// Stack diagram: each branch a leather-bound book on a shelf, placed by stack.js's layout(). The books are HTML buttons laid over
// an <svg> that holds only the edges, the planks and the base, so their text wraps and focus and aria-pressed come native.
// A book's tone comes only from the reviewer's verdict (verdicts.js sets it): the stack's own `tone` and `state` are the agent's word, shown as text ("agent says: ...").
// A pending node already says pending, so a state of 'pending' is not repeated.
const stateOf=n=>n.pending&&n.state==='pending'||!n.state?'':'agent says: '+n.state;
// A button for a node with a branch; a pending step is a plain outlined book. Id, title and summary are cut to the book by CSS (a long id with an ellipsis), and whole in the tooltip.
// shortcut: a fixed book size (stack.js W x H) clips long text, so a reader sees the rest only in the tooltip and the node's header; upgrade to per-row heights from measured text if clipping bites.
const book=(n,{x,y})=>{
 const at=`id="book-${n.id}" style="left:${x}px;top:${y}px" title="${esc(n.id+' '+(n.title||n.branch||'')+(n.summary?': '+n.summary:''))}"`,
  inner=`<span class="id">${n.id}</span><code>${n.pending?'pending':short(n.tip)}</code><span class="st">${esc(stateOf(n))}</span><span class="ttl">${esc(n.title||n.branch||'')}</span><span class="sum">${esc(n.summary||'')}</span>`+
  `<span class="sr">${n.parents?.length?'builds on '+n.parents.join(' and '):'starts from '+esc(D.main)}</span>`;
 return n.pending?`<div class="book pending" ${at}>${inner}</div>`:`<button class="book idle" ${at} aria-pressed="false" aria-describedby="seal-${n.id} prog-${n.id}">${inner}</button>`};
// The seal of a verdict hangs on the foot of its book (a sibling of the button, so the book's own box and text are as they were; it does not take clicks). verdicts.js fills it.
const seal=(n,{x,y})=>`<span class="seal" id="seal-${n.id}" style="left:${x+W-SEAL_X}px;top:${y+H-SEAL_Y}px" hidden><b></b><i></i></span>`;
// How many of its files are viewed, on a label under the book's plank, left of the seal (marks.js fills it).
const prog=(n,{x,y})=>`<span class="prog" id="prog-${n.id}" style="left:${x-6}px;top:${y+H+8}px"></span>`;
const diagram=dg=>{const {pos,BW,w,h,edge}=layout(D.nodes,D.main.length);
 const path=(a,b)=>`<path class="edge" d="${edge(a,b)}" marker-end="url(#ah)"/>`;
 dg.style.width=w+'px';dg.style.height=h+'px';
 dg.innerHTML=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="arrow" d="M0 0L10 5L0 10z"/></marker>
<linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--plate-edge)"/><stop offset=".45" style="stop-color:var(--plate-shine)"/><stop offset=".6" style="stop-color:var(--plate-body)"/><stop offset="1" style="stop-color:var(--plate-edge)"/></linearGradient>
<linearGradient id="plank" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--stand-top)"/><stop offset="1" style="stop-color:var(--stand-bottom)"/></linearGradient></defs>`+
 D.nodes.flatMap(n=>n.parents?.length?n.parents.map(p=>path(p,n.id)):[path('',n.id)]).join('')+
 `<g class="base"><rect x="0" y="${pos[''].y+H/2-22}" width="${BW}" height="44" rx="4"/><text class="t3" x="${BW/2}" y="${pos[''].y+H/2-4}">base</text><text class="t2" x="${BW/2}" y="${pos[''].y+H/2+13}">${esc(D.main)}</text></g>`+
 D.nodes.map(n=>`<rect class="plank" x="${pos[n.id].x-6}" y="${pos[n.id].y+H}" width="${W+12}" height="7" rx="1"/>`).join('')+`</svg>`+
 D.nodes.map(n=>book(n,pos[n.id])).join('')+D.nodes.filter(n=>!n.pending).map(n=>seal(n,pos[n.id])+prog(n,pos[n.id])).join('')};
