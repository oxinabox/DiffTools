// Moved-code ribbons, drawn behind the file boxes of each visible diff that has moves: a band from the moved-from rows (removed colour) to the
// moved-to rows (added colour), with an arrow along it. Boxes side by side in one row: across the gap between their facing edges. Any other pair
// (stacked, or in different rows): out through the left gutter, from each box's left edge.
// shortcut: a pair in one row with a box between them, or in different rows and columns, passes behind the boxes in between, so the ribbon shows only in the gaps and gutter there; upgrade by routing through the row gaps.
const draw=()=>{for(const {id,moves} of sets){const el=document.getElementById(id);if(!el.offsetParent)continue;
 const svg=el.querySelector('svg'),box=el.getBoundingClientRect(),hh=el.scrollHeight;
 svg.setAttribute('height',hh);svg.setAttribute('viewBox',`0 0 ${box.width} ${hh}`);
 const r=i=>document.getElementById(i).getBoundingClientRect(),edge=i=>document.getElementById(i).closest('.file').getBoundingClientRect(),t=y=>y-box.top;
 let total=0;// vertical length of all arrows, for check.sh
 svg.innerHTML=`<defs><marker id="mv-${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path class="ribbon-head" d="M0 0L10 5L0 10z"/></marker></defs>`+
 moves.map((m,i)=>{const [a1,a2,b1,b2]=m.ids.map(r),ya=t(a1.top),yA=t(a2.bottom),yb=t(b1.top),yB=t(b2.bottom),ym=(ya+yA)/2,yn=(yb+yB)/2;
  const fb=edge(m.ids[0]),tb=edge(m.ids[2]),across=Math.abs(fb.top-tb.top)<1&&(fb.right<=tb.left||tb.right<=fb.left),east=fb.right<=tb.left,
   xa=(across&&east?fb.right:fb.left)-box.left,xb=(across&&!east?tb.right:tb.left)-box.left,mx=(xa+xb)/2,
   gx=across?mx:4+Math.min(i,4)*6,gi=across?mx:gx+12,gm=across?mx:gx+6,hx=xb+(across&&!east?6:-6);
  total+=Math.abs(ym-yn);
  // An arrow with another box across its path is only seen in the gaps, so it is dotted, and a dot marks where it starts.
  const mine=b=>b.left===fb.left&&b.top===fb.top||b.left===tb.left&&b.top===tb.top,
   behind=[...el.querySelectorAll('.file')].map(f=>f.getBoundingClientRect()).some(b=>!mine(b)&&b.right>box.left+Math.min(xa,xb,gx)&&b.left<box.left+Math.max(xa,xb)&&[ym,yn].some(y=>b.top<box.top+y&&box.top+y<b.bottom));
  // across: the two outlines join the blocks' tops and bottoms. Through the gutter: both start at the first moved-from row,
  // and the outer one joins the far ends of the two blocks
  const band=across?`M${xa} ${ya}C${mx} ${ya} ${mx} ${yb} ${xb} ${yb}L${xb} ${yB}C${mx} ${yB} ${mx} ${yA} ${xa} ${yA}z`
   :ya<yb?`M${xa} ${ya}C${gx} ${ya} ${gx} ${yB} ${xb} ${yB}L${xb} ${yb}C${gi} ${yb} ${gi} ${yA} ${xa} ${yA}z`
   :`M${xa} ${ya}L${xa} ${yA}C${gx} ${yA} ${gx} ${yb} ${xb} ${yb}L${xb} ${yB}C${gi} ${yB} ${gi} ${ya} ${xa} ${ya}z`;
  return `<linearGradient id="rg-${id}-${i}" gradientUnits="userSpaceOnUse" x1="${across?xa:0}" y1="${across?0:ym}" x2="${across?xb:0}" y2="${across?0:yn}"><stop offset="0" style="stop-color:var(--del-bg)"/><stop offset="1" style="stop-color:var(--add-bg)"/></linearGradient>`+
   `<path class="ribbon" data-rows="${m.ids}" fill="url(#rg-${id}-${i})" d="${band}"/><path class="ribbon-arrow${behind?' behind':''}" d="M${xa} ${ym}C${gm} ${ym} ${gm} ${yn} ${hx} ${yn}" marker-end="url(#mv-${id})"/><circle class="ribbon-dot" cx="${xa}" cy="${ym}" r="5"/>`}).join('');
 el.dataset.arrows=Math.round(total)}};
// Also watches the composer's text box (comments.js): dragged taller in the shorter of two boxes, it moves rows but not the page's height.
const redraw=new ResizeObserver(draw);redraw.observe(document.getElementById('review'));
document.fonts?.ready.then(draw);

