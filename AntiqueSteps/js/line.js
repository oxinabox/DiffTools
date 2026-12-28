const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=s=>s.slice(0,9);
// Changed words. Tokens are words, whitespace runs and single other characters; L[i][j] is the LCS length of x[i..] and y[j..].
const toks=s=>s.match(/\w+|\s+|[^\w\s]/gu)??[];// u: a character outside the BMP is one token, not two halves
const lcs=(x,y)=>{const L=Array.from({length:x.length+1},()=>new Uint16Array(y.length+1));
 for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)L[i][j]=x[i]===y[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);return L};
const sim=(a,b)=>{const x=toks(a),y=toks(b);return x.length>400||y.length>400?0:lcs(x,y)[0][0]/Math.max(x.length,y.length,1)};
// [ranges of a, ranges of b]: [start, end) character ranges of the tokens outside the LCS, adjacent ones merged.
// null when either line is over 400 tokens or they share under 30% of the longer one's tokens: a rewrite is just tinted.
const wordDiff=(a,b)=>{const x=toks(a),y=toks(b);if(x.length>400||y.length>400)return null;
 const L=lcs(x,y),kx=new Set(),ky=new Set();if(L[0][0]<.3*Math.max(x.length,y.length))return null;
 for(let i=0,j=0;i<x.length&&j<y.length;)if(x[i]===y[j]){kx.add(i++);ky.add(j++)}else if(L[i+1][j]>=L[i][j+1])i++;else j++;
 const ranges=(t,kept)=>{const out=[];let at=0;
  t.forEach((s,i)=>{if(!kept.has(i)){if(out.at(-1)?.[1]===at)out.at(-1)[1]+=s.length;else out.push([at,at+s.length])}at+=s.length});return out};
 return [ranges(x,kx),ranges(y,ky)]};
// In each block of removed then added rows (moved rows left out), pair line i with line i when the runs are the same
// length, else greedily by similarity of at least 0.5, and mark each pair's changed words on its rows (r.w).
// shortcut: the greedy pairing compares every removed line with every added one; cap the block if huge blocks get slow.
const markWords=f=>{for(let i=0;i<f.rows.length;){if(f.rows[i].k!=='-'){i++;continue}
 let j=i,e;while(f.rows[j]?.k==='-')j++;for(e=j;f.rows[e]?.k==='+';)e++;
 const del=f.rows.slice(i,j).filter(r=>!r.mv),add=f.rows.slice(j,e).filter(r=>!r.mv),used=new Set();
 const pairs=del.length===add.length?del.map((d,x)=>[d,add[x]]):del.flatMap(d=>add.map(a=>[sim(d.t,a.t),d,a])).filter(p=>p[0]>=.5)
  .sort((p,q)=>q[0]-p[0]).filter(([,d,a])=>!used.has(d)&&!used.has(a)&&used.add(d).add(a)).map(([,d,a])=>[d,a]);
 for(const [d,a] of pairs){const w=wordDiff(d.t,a.t);if(w)[d.w,a.w]=w}
 i=e}};
// A row's code: syntax spans from build.py's runs (a class letter and a length per run; '.' is plain), and over them the
// changed-word marks (ranges), each mark wrapping the syntax spans inside it. Runs that do not add up to the line are ignored.
const code=(t,runs,marks=[])=>{let seg=[],at=0;
 for(const [,c,n] of (runs??'').matchAll(/([a-z.])(\d+)/g)){seg.push([at,at+ +n,c]);at+=+n}
 if(at!==t.length)seg=[[0,t.length,'.']];
 const paint=(a,b)=>seg.filter(([s,e])=>e>a&&s<b).map(([s,e,c])=>{const x=esc(t.slice(Math.max(s,a),Math.min(e,b)));return c==='.'?x:`<span class="t-${c}">${x}</span>`}).join('');
 let html='';at=0;for(const [a,b] of marks){html+=paint(at,a)+`<span class="w">${paint(a,b)}</span>`;at=b}return html+paint(at,t.length)};
// Comment anchors. A row is named by its diff's tip (a node's, or a commit's), file, side (old or new), line number and line text, never by an
// element id, which shifts when a file is added ahead of it. JSON keeps the parts apart whatever characters they hold.
// A comment on a whole node, file or commit (scope) is named by that and its file.
const anchorKey=({scope,tip,path,side,line,text})=>JSON.stringify(scope?[tip,scope,path??null]:[tip,path,side,line,text]);
// The row (of {path, side, line, text}) a comment belongs on after the diff changed, or null when it is outdated: the same file and side,
// the same text, on the nearest line (the line itself when it is still there; the earlier of two equally near).
// shortcut: a common line such as "}" moved far may land on another "}"; upgrade by also matching the lines around it.
// With a scope, `rows` are the headings {scope, commit, path} instead: the one of that very node, file or commit. Nothing is guessed: a renamed file or a rebased commit is outdated.
const place=(c,rows)=>c.scope?rows.find(r=>r.scope===c.scope&&r.commit===c.commit&&(c.scope!=='file'||r.path===c.path))??null:rows.filter(r=>r.path===c.path&&r.side===c.side&&r.text===c.text)
 .sort((p,q)=>Math.abs(p.line-c.line)-Math.abs(q.line-c.line)||p.line-q.line)[0]??null;
// The id of a draft's shared row. An edit gives a draft a new time, so a new wording is a new row: the agent applies each row id once (SKILL.md, step 5).
const rowIdOf=d=>d.id+'-'+d.at;
// Drafts not yet in the shared rows: a Submit whose marker's answer was lost, or that could not delete a draft, leaves it in both places. One reworded since it was sent is a draft again.
// A verdict draft (kind) is a shared verdict row (vsubs) of the same node, author and time.
const unsent=(drafts,subs,vsubs=[])=>{const done=new Set(subs.map(s=>s.id));return drafts.filter(d=>d.kind?!vsubs.some(r=>r.node===d.node&&r.at===d.at&&r.author===d.author):!done.has(rowIdOf(d)))};
// What the draft's writer has already submitted that is later than it: a verdict on the same node, or a wording of the same comment. An old write can land after that, and would show as a draft.
// `at` is a device's clock, but a new verdict or wording is timed after those its page knows of (setVerdict, saveCompose), so an earlier draft was made without knowing the later row.
// shortcut: it may still be the newer one, made on a device whose clock is behind before the row reached it, so the page only says what the times are; a list of the versions a row was written over would prove it.
// The time of a new version of a draft: now, but after these times (its own past, what was submitted), as a device's clock may be behind. A time beyond any date (8.64e15) is left out:
// a row in the database may hold one, and from 2^53 up no time can follow it (2^53 + 1 is 2^53), so the draft would pass for that row.
const timeAfter=ats=>{let at=Math.max(Date.now(),...ats.filter(t=>t<8.64e15).map(t=>t+1));while(ats.includes(at))at++;return at};
const newerSent=(d,subs,vsubs)=>(d.kind?vsubs.filter(r=>r.node===d.node):subs.filter(r=>r.id===rowIdOf({id:d.id,at:r.at}))).filter(r=>r.author===d.author&&r.at>d.at).sort((a,b)=>b.at-a.at)[0];
// The only way text from the database (or anywhere not ours) becomes markup: html`<p>${text}</p>` escapes every value, unless it is another
// html`` result (or an array of values), and markup() takes the string out of one, refusing anything else. A string is never trusted as markup.
const SAFE=Symbol('safe');
const html=(strs,...vals)=>({[SAFE]:strs[0]+vals.map((v,i)=>[].concat(v).map(x=>x?.[SAFE]??esc(x)).join('')+strs[i+1]).join('')});
const markup=h=>{if(!(SAFE in Object(h)))throw new Error('not html`` output');return h[SAFE]};
