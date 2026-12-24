// Run in the built moves fixture (example/moves-stack.json) by check.sh: shows its nodes in turn, M1 (three files merge into a fourth) and
// S1 (one file split into four), and logs into <pre id="under" hidden>, per node, what is painted on top of every code row's text
// (elementFromPoint, with the ribbons made hittable: a ribbon on top of code would be the answer), whether some ribbon reaches a box that
// is not its own, and where each file box sits. The window is tall (check.sh), so every row is on screen.
const style = document.createElement("style"); style.textContent = ".diffset>svg, .diffset>svg *{pointer-events:auto !important}"; document.head.append(style);
const out = {};
// S1 first: the page opens on M1, and only a switch of node redraws the ribbons after boxes.js has un-hidden the + buttons (taller rows).
for (const id of ["S1", "M1"]) {
  document.getElementById("book-" + id).click();
  const d = document.querySelector(`#${id}-all`), boxes = [...d.querySelectorAll(".file")];
  let rows = 0; const covered = [];
  for (const pre of d.querySelectorAll(".row:not(.h) pre")) {
    if (!pre.offsetParent) continue;
    const r = pre.getBoundingClientRect(), top = document.elementFromPoint(r.left + 4, r.top + r.height / 2);
    rows++; if (!top || !pre.closest(".row").contains(top)) covered.push([pre.closest(".row").id, top?.tagName, top?.getAttribute("class")]);
  }
  const hit = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
  out[id] = { rows, covered, behind: d.querySelectorAll(".ribbon-arrow.behind").length, gradients: [...d.querySelectorAll("path.ribbon")].map(checkGradient), boxes: boxes.length, tops: boxes.map(b => Math.round(b.getBoundingClientRect().top + scrollY)), bottoms: boxes.map(b => Math.round(b.getBoundingClientRect().bottom + scrollY)),
    inTheWay: [...d.querySelectorAll("path.ribbon")].map(p => { const own = new Set(p.dataset.rows.split(",").map(i => document.getElementById(i).closest(".file"))), r = p.getBoundingClientRect();
      return boxes.filter(b => !own.has(b) && hit(r, b.getBoundingClientRect())).length; }) };
}
const pre = document.createElement("pre"); pre.id = "under"; pre.hidden = true; pre.textContent = JSON.stringify({ vw: document.documentElement.clientWidth, nodes: out });
document.body.append(pre);
