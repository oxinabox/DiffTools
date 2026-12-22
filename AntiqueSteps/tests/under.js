// Run in the built layout fixture's merge node (M1) by check.sh: logs into <pre id="under" hidden> whether each ribbon's bounding box
// reaches a box that is not one of its own two, and what decides who paints on top: the svg's z-index and position, and .files' position.
const css = e => getComputedStyle(e);
const out = [...document.querySelectorAll(".diffset.moves")].filter(d => d.offsetParent).map(d => {
  const svg = d.querySelector(":scope > svg"), files = d.querySelector(".files"), boxes = [...d.querySelectorAll(".file")];
  const hit = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
  return { svgZ: css(svg).zIndex, svgPos: css(svg).position, filesPos: css(files).position, svgFirst: !!(svg.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING),
    inTheWay: [...d.querySelectorAll("path.ribbon")].map(p => { const own = new Set(p.dataset.rows.split(",").map(i => document.getElementById(i).closest(".file"))), r = p.getBoundingClientRect();
      return boxes.filter(b => !own.has(b) && hit(r, b.getBoundingClientRect())).length; }) };
});
const pre = document.createElement("pre"); pre.id = "under"; pre.hidden = true; pre.textContent = JSON.stringify({ vw: document.documentElement.clientWidth, sets: out });
document.body.append(pre);
