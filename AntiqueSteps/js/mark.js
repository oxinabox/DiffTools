// Read marks, the pure part: what a mark is and whether it still holds. No page, no db (the page's side is marks.js, the db's is db.js).
// A mark is the reader's own bookkeeping, one row each, so two tabs that mark different things never write over each other:
//   n_<node>          {node, tips, at}            the node was read, on these tips (a verdict's `tips`, judged by the same rule: verdict.js)
//   f_<node>_<path>   {node, path, old, new, at}  the file was viewed in the node's whole diff, whose two sides were these blobs
// Taking a mark off deletes its row. `at` only tells two writes apart; nothing is decided by comparing times.
// A document's id is at most 200 bytes: a longer one is cut, and ends in ~ and a hash of the whole (no other id has a ~).
const fit=id=>id.length<=200?id:id.slice(0,190)+'~'+[...id].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261).toString(36);
const nodeMark=node=>fit('n_'+node);
// an id holds no / : any character but a letter, a digit, . and - is written as its code point between two _ (a node's id has no _)
const fileMark=(node,path)=>fit(`f_${node}_`+path.replace(/[^A-Za-z0-9.-]/gu,c=>`_${c.codePointAt(0).toString(16)}_`));
const markOk=d=>typeof d.at==='number'&&typeof d.node==='string'&&(/^n_/.test(d.id)?tipsOk(d.tips):/^f_/.test(d.id)&&['path','old','new'].every(k=>typeof d[k]==='string'));
// The mark of a node, or of a file of it, or null. recOf(id) is the row with that id, or nothing; a row that names another file (two long paths with one hash) is not this one's mark.
const markAt=(recOf,node,path)=>{const r=recOf(path===undefined?nodeMark(node):fileMark(node,path));return r&&r.node===node&&r.path===path?r:null};
// {path: {old, new}}: the blobs on both sides of every file shown in a diff (git's text), from the headers' index lines; zeros for no such side. What the header says of a
// changed or new mode belongs to the new side: a chmod changes no blob. For a file git names none for
// (a pure rename, a chmod) the new side is what git says of it instead (the source of the rename, the modes): that is all the page shows of it.
// Generated files are folded, so they are not files to view. Two sections of one path (a file that changed type) are one file.
const sidesOf=(diff,generated=[])=>{const out=Object.create(null);
 for(const s of ('\n'+diff).split('\ndiff --git ').slice(1)){const head=s.split('\n@@',1)[0],[first,...says]=head.split('\n'),path=first.split(' b/')[1],i=head.match(/^index (\w+)\.\.(\w+)/m);
  if(!generated.includes(path))out[path]={old:out[path]?.old??i?.[1]??'',new:(i?[i[2],...says.filter(l=>/^(old|new|new file) mode /.test(l))]:says.filter(Boolean)).join('\n')}}
 return out};
// 'unset', 'fresh', or 'stale': what was marked is not what is shown now
const fileState=(rec,side)=>!rec?'unset':rec.old===side.old&&rec.new===side.new?'fresh':'stale';
const nodeState=(rec,now)=>{const changes=rec?changedTips(rec,now):[];return {state:!rec?'unset':changes.length?'stale':'fresh',changes}};
// How many of a node's m shown files have a fresh tick.
const progress=(node,sides,recOf)=>{const all=Object.entries(sides);return {n:all.filter(([p,s])=>fileState(markAt(recOf,node,p),s)==='fresh').length,m:all.length}};
// known: the marks have been read; before that, 0 viewed would be a guess
const progressText=({n,m},known)=>!m?'no files to view':`${known?`${n} of `:''}${m} file${m>1?'s':''}${known?' viewed':''}`;
