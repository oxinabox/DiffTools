// Moved-code ribbons, drawn over each visible diff that has moves: a band through the left gutter from the moved-from
// rows (red) to the moved-to rows (green), with an arrow along it.
const draw=()=>{for(const {id,moves} of sets){const el=document.getElementById(id);if(!el.offsetParent)continue;
 const svg=el.querySelector('svg'),box=el.getBoundingClientRect(),hh=el.scrollHeight;
 svg.setAttribute('height',hh);svg.setAttribute('viewBox',`0 0 ${box.width} ${hh}`);
 const r=i=>document.getElementById(i).getBoundingClientRect(),t=y=>y-box.top;
 let total=0;// vertical length of all arrows, for check.sh
 svg.innerHTML=`<defs><marker id="mv-${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path class="ribbon-head" d="M0 0L10 5L0 10z"/></marker></defs>`+
 moves.map((m,i)=>{const [a1,a2,b1,b2]=m.ids.map(r),ya=t(a1.top),yA=t(a2.bottom),yb=t(b1.top),yB=t(b2.bottom),ym=(ya+yA)/2,yn=(yb+yB)/2;
  const xa=document.getElementById(m.ids[0]).closest('.file').getBoundingClientRect().left-box.left,gx=4+Math.min(i,4)*6,gi=gx+12,gm=gx+6;
  total+=Math.abs(ym-yn);
  // both outlines start at the first moved-from row, and the outer one joins the far ends of the two blocks
  const band=ya<yb?`M${xa} ${ya}C${gx} ${ya} ${gx} ${yB} ${xa} ${yB}L${xa} ${yb}C${gi} ${yb} ${gi} ${yA} ${xa} ${yA}z`
   :`M${xa} ${ya}L${xa} ${yA}C${gx} ${yA} ${gx} ${yb} ${xa} ${yb}L${xa} ${yB}C${gi} ${yB} ${gi} ${ya} ${xa} ${ya}z`;
  return `<linearGradient id="rg-${id}-${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${ym}" x2="0" y2="${yn}"><stop offset="0" style="stop-color:var(--del)"/><stop offset="1" style="stop-color:var(--add)"/></linearGradient>`+
   `<path class="ribbon" fill="url(#rg-${id}-${i})" d="${band}"/><path class="ribbon-arrow" d="M${xa} ${ym}C${gm} ${ym} ${gm} ${yn} ${xa-6} ${yn}" marker-end="url(#mv-${id})"/>`}).join('');
 el.dataset.arrows=Math.round(total)}};
new ResizeObserver(draw).observe(document.getElementById('review'));
document.fonts?.ready.then(draw);

