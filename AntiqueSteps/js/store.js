const D=JSON.parse(document.getElementById('data').textContent),byId=Object.assign(Object.create(null),Object.fromEntries(D.nodes.map(n=>[n.id,n])));
// Tables keyed by node id have no prototype, so ids like toString or constructor are plain keys.
// Pending steps have no branch yet: a book in the diagram, nothing to review.
const R=D.nodes.filter(n=>!n.pending);
// ?order=original keeps git's file order in moved-code columns; check.sh uses it to measure what the greedy order saves.
const ORIGINAL_ORDER=new URLSearchParams(location.search).get('order')==='original';
// View state: sel = the id of the one shown node (null when every step is pending), open = ids of the open commits (of any node), theme = the id of the page's theme, scheme = system | light | dark (the toggle beside the picker),
// compose = the open comment composer ({node, commit, tip, path, side, line, text, body, edit}) or null, drafts and subs = the db's drafts (of comments, and of verdicts: kind) and submitted comments, vsubs = the submitted verdict rows, db = 'wait', 'ok', 'view' (this reader may not write) or 'none' (need says why), busy = a Submit is running, pending = draft writes (save, edit, delete) not yet answered and saving = the composer's save is one of them (Submit and Cancel wait for them), dl = whether the drafts list has had an answer from the db ('wait', 'ok', 'late' after 10 s, or 'ended' by an error: nothing more will come), older = how many reads of submitted rows got no answer (Retry asks again), loading = a read of them is still out, vread = whether every submitted verdict has been read ('ok', 'wait' or 'failed'; db.js), marks = the read marks by id and ml = whether they have been read ('wait', 'ok', 'late' when not or not whole, or 'ended' by an error; marks.js), skipped = how many db rows of the wrong shape were not shown (the db's, so a save cannot clear it), err = the last problem to show. Only set() writes it; it then
// calls every on() listener, which mirrors S into the page. snapshot() is what the viewer keeps across a republish (and the writes of verdicts and marks still out: verdicts.js, marks.js).
const S={sel:null,open:[],theme:D.theme,scheme:'system',compose:null,drafts:[],subs:[],vsubs:[],db:'wait',need:'the database capability, and this page cannot reach it',busy:false,pending:0,saving:false,err:'',skipped:0,older:0,dl:'wait',loading:true,vread:'wait',marks:new Map(),ml:'wait'},listeners=[];
const set=patch=>{Object.assign(S,patch);listeners.forEach(f=>f())};
// A status text is written only when it changes: set() runs on every key typed, and a screen reader may read out each write.
const say=(e,t)=>{if(e.textContent!==t)e.textContent=t};
const on=f=>listeners.push(f);
const snapshot=()=>{const v=unwritten(),m=keptMarks();return {sel:S.sel,open:[...S.open],theme:S.theme,scheme:S.scheme,compose:S.compose,...(Object.keys(v).length&&{verdicts:v}),...(Object.keys(m).length&&{marks:m})}};
