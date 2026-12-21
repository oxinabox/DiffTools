const D=JSON.parse(document.getElementById('data').textContent),byId=Object.assign(Object.create(null),Object.fromEntries(D.nodes.map(n=>[n.id,n])));
// Tables keyed by node id have no prototype, so ids like toString or constructor are plain keys.
// Pending steps have no branch yet: a book in the diagram and a line in the catalogue, nothing to review.
const R=D.nodes.filter(n=>!n.pending);
// ?order=original keeps git's file order in moved-code columns; check.sh uses it to measure what the greedy order saves.
const ORIGINAL_ORDER=new URLSearchParams(location.search).get('order')==='original';
// View state: sel = ids of the shown nodes (in diagram order), open = ids of the open commits. Only set() writes it; it then
// calls every on() listener, which mirrors S into the page. snapshot() is what the viewer keeps across a republish.
const S={sel:[],open:[]},listeners=[];
const set=patch=>{Object.assign(S,patch);listeners.forEach(f=>f())};
const on=f=>listeners.push(f);
const snapshot=()=>({sel:[...S.sel],open:[...S.open]});
