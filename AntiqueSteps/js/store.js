const D=JSON.parse(document.getElementById('data').textContent),byId=Object.assign(Object.create(null),Object.fromEntries(D.nodes.map(n=>[n.id,n])));
// Tables keyed by node id have no prototype, so ids like toString or constructor are plain keys.
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tone=n=>['ok','warn','idle'].includes(n.tone)?n.tone:'idle';
document.getElementById('title').textContent=D.title;document.getElementById('intro').textContent=D.intro;

// BrightFlow's diff parser and move finder, inserted by build.py: parse(text) -> files, findMoves(files) -> moves.
