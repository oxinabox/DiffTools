// What a table of the page's data has for a file name, which may also be a name that every object has, such as constructor.
const entry=(table,name)=>Object.hasOwn(table,name)?table[name]:undefined;
// A file's lines, from build.py's line_table: its runs of the distinct `lines`. The empty line after a last newline is not one of them.
const linesOf=(lines,runs)=>{const out=[];for(let i=0;i<runs.length;i+=2)for(let k=0;k<runs[i+1];k++)out.push(lines[runs[i]+k]);
 if(out.length>1&&out.at(-1)==='')out.pop();return out};
// The unchanged lines git left out of a file's diff, as gaps: new lines a..b (old = new + off), sitting above the hunk
// header row `before`, or, with before === rows.length, below the last hunk. Gaps with no lines are left out.
const hunkGaps=(rows,nLines)=>{const gaps=[];let end=0,off=0;
 const gap=(before,a,b)=>{if(a<=b)gaps.push({before,a,b,off})};
 rows.forEach((r,ri)=>{if(r.k!=='h')return;
  // a zero-length side starts after its line, not on it
  const h=r.t.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/),ol=+(h[2]??1),nl=+(h[4]??1),os=+h[1]+!ol,ns=+h[3]+!nl;
  off=os-ns;gap(ri,end+1,ns-1);end=ns+nl-1;off+=ol-nl});
 gap(rows.length,end+1,nLines);return gaps};
// Greedy, to keep arrows short: rank file pairs by lines moved between them; going down the ranking, a pair's files are
// placed next to each other, or the unplaced one next to its placed partner, past that one's heavier partners (as heavy: in git's order). Unmoved files keep git's order above.
const fileOrder=(nFiles,moves,original)=>{const weight={},linked=[];
 moves.forEach(m=>{const k=m.from[0]+' '+m.to[0];weight[k]=(weight[k]||0)+m.len});
 for(const [s,d] of Object.keys(weight).sort((a,b)=>weight[b]-weight[a]).map(k=>k.split(' ').map(Number))){
  let si=linked.indexOf(s),di=linked.indexOf(d);
  if(si<0&&di<0)linked.push(s,d);
  else if(di<0){while(weight[s+' '+linked[si+1]])si++;linked.splice(si+1,0,d)}
  else if(si<0){while(weight[linked[di-1]+' '+d]>weight[s+' '+d])di--;linked.splice(di,0,s)}}
 const all=[...Array(nFiles).keys()];return original?all:all.filter(i=>!linked.includes(i)).concat(linked)};
