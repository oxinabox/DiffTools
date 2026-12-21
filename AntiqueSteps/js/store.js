const D=JSON.parse(document.getElementById('data').textContent),byId=Object.assign(Object.create(null),Object.fromEntries(D.nodes.map(n=>[n.id,n])));
// Tables keyed by node id have no prototype, so ids like toString or constructor are plain keys.
// Pending steps have no branch yet: a book in the diagram and a line in the catalogue, nothing to review.
const R=D.nodes.filter(n=>!n.pending);
// ?order=original keeps git's file order in moved-code columns; check.sh uses it to measure what the greedy order saves.
const ORIGINAL_ORDER=new URLSearchParams(location.search).get('order')==='original';
