// Read marks on screen for the checks that look at pixels (themes.js, coexist.js, markshots.js), put into the db stub as an earlier session would have left them: of A1 the first and third
// file viewed and the second viewed before it changed, all of A2, one file of B1; A1 and C1 read before A1 changed, B1 read. Usage: await addMarks(b) once the page is open.
const { sidesOf, fileMark, nodeMark } = require("./load.js").load(["sidesOf", "fileMark", "nodeMark"], ...["line", "verdict", "mark"].map(f => `AntiqueSteps/js/${f}.js`));
const OLD = "8c4e1b7a92d05f36c1a4b8e7d2f9a0c35b6e1d48";
exports.addMarks = async b => {
  const D = await b.ev(`JSON.parse(document.getElementById("data").textContent)`), by = Object.fromEntries(D.nodes.map(n => [n.id, n])), rows = [];
  const anc = (id, o = {}) => { o[id] = by[id].tip; (by[id].parents || []).forEach(p => anc(p, o)); return o; };
  const files = (node, n, stale) => Object.entries(sidesOf(by[node].diff, by[node].generated)).slice(0, n).forEach(([path, side], i) => rows.push([fileMark(node, path), { node, path, ...side, ...(i === stale && { old: OLD }), at: 1 }]));
  files("A1", 3, 1); files("A2", 1e9); files("B1", 1);
  rows.push([nodeMark("A1"), { node: "A1", tips: { A1: OLD }, at: 1 }], [nodeMark("B1"), { node: "B1", tips: anc("B1"), at: 1 }], [nodeMark("C1"), { node: "C1", tips: { ...anc("C1"), A1: OLD }, at: 1 }]);
  await b.ev(`${JSON.stringify(rows)}.forEach(([id, d]) => __db.put("data/users/u1/lists/marks/" + id, d))`);
  for (let i = 0; i < 60; i++) { if (await b.ev(`document.getElementById("prog-A1").textContent.startsWith("2 of ")`)) return; await new Promise(r => setTimeout(r, 50)); }
  throw new Error("the page did not show the marks");
};
// what is wrong with where the marks are: the label of every book (whole up to 88 of 88 files; with three-digit counts the numbers are, and the last word may end in an ellipsis), the shown node's heading, and its files' headers
exports.fitM = `(() => { const R = e => e.getBoundingClientRect(), bad = [], hit = (a, c) => a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
  const labels = [...document.querySelectorAll("#diagram .prog")], others = [...document.querySelectorAll("#diagram .book, #diagram .seal:not([hidden])")];
  for (const p of labels) { const was = p.textContent; for (const t of [was, "88 of 88 files viewed", "188 of 188 files"]) { p.textContent = t; if (p.scrollWidth > p.clientWidth) bad.push(t + " is cut off under its book"); for (const o of others) if (hit(R(p), R(o))) bad.push(p.id + " lies over " + o.id); } p.textContent = was; }
  const head = document.querySelector("section.node>header"), h = R(head), items = [...head.querySelectorAll(".read>*")].filter(e => e.getClientRects().length);
  for (const e of items) { const r = R(e); if (r.left < h.left - 0.5 || r.right > h.right + 0.5 || r.right > innerWidth + 0.5) bad.push(e.id + " sticks out of the heading"); for (const o of items) if (o !== e && hit(r, R(o))) bad.push(e.id + " overlaps " + o.id); }
  const boxes = [...document.querySelectorAll(".viewed")];
  for (const v of boxes) { const r = R(v), f = R(v.parentElement), name = v.querySelector("input").dataset.path, t = document.createRange(); t.selectNodeContents(v.parentElement.querySelector("h4"));
    if (r.left < f.left || r.right > f.right || r.top < f.top || r.bottom > f.bottom) bad.push("the box of " + name + " sticks out of the file's header");
    if ([...t.getClientRects()].some(c => hit(r, c))) bad.push("the box of " + name + " lies over the file's name"); }
  return { bad: [...new Set(bad)], labels: labels.length, boxes: boxes.length }; })()`;
