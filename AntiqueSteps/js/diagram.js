// Stack diagram: each branch a leather-bound book on a shelf, placed by stack.js's layout(), drawn into the <svg> `dg`.
const tone=n=>['ok','warn','idle'].includes(n.tone)?n.tone:'idle';
// A pending node already says pending, so a state of 'pending' is not repeated.
const stateOf=n=>n.pending&&n.state==='pending'?'':n.state||'';
const diagram=dg=>{const {pos,BW,w,h,edge}=layout(D.nodes,D.main.length);
 const path=(a,b)=>`<path class="edge" d="${edge(a,b)}" marker-end="url(#ah)"/>`;
 dg.setAttribute('viewBox',`0 0 ${w} ${h}`);dg.setAttribute('width',w);dg.setAttribute('height',h);
 dg.setAttribute('aria-label',D.nodes.map(n=>`${n.id} (${[n.pending&&'pending',stateOf(n)].filter(Boolean).join(', ')||'no state'}) ${n.parents?.length?'builds on '+n.parents.join(' and '):'starts from '+D.main}`).join('; '));
 dg.innerHTML=`<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="arrow" d="M0 0L10 5L0 10z"/></marker>
<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d5a1d"/><stop offset=".45" stop-color="#f3dc94"/><stop offset=".6" stop-color="#c9a24a"/><stop offset="1" stop-color="#7d5a1d"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="plank" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8703a"/><stop offset="1" stop-color="#3a2210"/></linearGradient></defs>`+
 D.nodes.flatMap(n=>n.parents?.length?n.parents.map(p=>path(p,n.id)):[path('',n.id)]).join('')+
 `<g class="base"><rect x="0" y="${pos[''].y+H/2-22}" width="${BW}" height="44" rx="4"/><text class="t3" x="${BW/2}" y="${pos[''].y+H/2-4}">base</text><text class="t2" x="${BW/2}" y="${pos[''].y+H/2+13}">${esc(D.main)}</text></g>`+
 D.nodes.map(n=>{const {x,y}=pos[n.id],c=x+W/2;return (n.pending?`<g class="book pending" id="book-${n.id}"><title>${esc(n.title||'')} (pending)</title>`:
 `<g class="book ${tone(n)}" id="book-${n.id}" tabindex="0" role="checkbox" aria-checked="false" aria-label="${n.id} ${esc(n.title||n.branch)}"><title>${esc(n.title||n.branch)}</title>`)+`
<rect class="ring" x="${x-8}" y="${y-6}" width="${W+16}" height="${H+19}" rx="7"/><rect class="plank" x="${x-6}" y="${y+H}" width="${W+12}" height="7" rx="1"/>
<rect class="cover" x="${x}" y="${y}" width="${W}" height="${H}" rx="5"/><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="5" fill="url(#sheen)"/><rect class="band" x="${x+10}" y="${y}" width="5" height="${H}"/><rect class="band" x="${x+W-15}" y="${y}" width="5" height="${H}"/>
<text class="t1" x="${c}" y="${y+23}">${esc(n.id)}</text><text class="t2" x="${c}" y="${y+40}">${n.pending?'pending':short(n.tip)}</text><text class="t3" x="${c}" y="${y+57}">${esc(stateOf(n))}</text></g>`}).join('')};
