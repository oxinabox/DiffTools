const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("./load.js");
const { layout, W, H } = load(["layout", "W", "H"], "AntiqueSteps/js/stack.js");

const stack = name => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "example", name), "utf8"));
const lay = s => layout(s.nodes, s.main.length);

// The boxes an edge must not run through: every book, and the base plaque (touching a box's edge is fine).
const boxes = (s, L) => [...s.nodes.map(n => ({ id: n.id, x: L.pos[n.id].x, y: L.pos[n.id].y, w: W, h: H })),
  { id: "base", x: 0, y: L.pos[""].y + H / 2 - 22, w: L.BW, h: 44 }];
const points = d => { const pts = [];
  for (const [, cmd, v] of d.matchAll(/([MHV])([\d.]+(?: [\d.]+)?)/g))
    pts.push(cmd === "M" ? v.split(" ").map(Number) : cmd === "H" ? [+v, pts.at(-1)[1]] : [pts.at(-1)[0], +v]);
  return pts };
const crossings = (s, L) => s.nodes.flatMap(n => (n.parents?.length ? n.parents : [""]).flatMap(p => {
  const pts = points(L.edge(p, n.id));
  return boxes(s, L).flatMap(b => pts.slice(1).filter(([x2, y2], i) => { const [x1, y1] = pts[i];
    return Math.max(x1, x2) > b.x && Math.min(x1, x2) < b.x + b.w && Math.max(y1, y2) > b.y && Math.min(y1, y2) < b.y + b.h }).map(() => `${p || "base"}->${n.id} through ${b.id}`)) }));

for (const name of ["stack.json", "skip-stack.json", "proto-stack.json"])
  test(`layout: in ${name} no edge crosses a book or the base`, () => {
    const s = stack(name), L = lay(s);
    assert.equal(boxes(s, L).length, s.nodes.length + 1);
    assert.deepEqual(crossings(s, L), []);
  });

test("layout: a node is one column right of its furthest parent, and an edge that skips columns runs in the lane below the rows", () => {
  const s = stack("skip-stack.json"), L = lay(s);
  assert.deepEqual(Object.fromEntries(s.nodes.map(n => [n.id, L.depth[n.id]])), { P: 1, Q: 2, R: 3, S: 4 });
  assert.match(L.edge("P", "S"), new RegExp(`V${L.lane}H`));
  assert.doesNotMatch(L.edge("R", "S"), new RegExp(`V${L.lane}H`));
  assert.ok(L.lane < L.h);
});

test("layout: ids that are names on every JavaScript object each get a book in their own column", () => {
  const s = stack("proto-stack.json"), L = lay(s);
  assert.deepEqual(s.nodes.map(n => n.id), ["toString", "constructor", "hasOwnProperty"]);
  const xs = s.nodes.map(n => L.pos[n.id].x);
  assert.equal(new Set(xs).size, 3);
  assert.ok(xs.every(x => Number.isFinite(x)));
});

test("pickNode: the first wish that names a node with a branch, else the first such node, else nothing", () => {
  const { pickNode } = load(["pickNode"], "AntiqueSteps/js/stack.js");
  const ids = ["A1", "A2", "B1"];
  assert.equal(pickNode(ids, "B1", "A2"), "B1");
  assert.equal(pickNode(ids, "ZZ", "A2"), "A2", "an unknown saved id falls to the next wish");
  assert.equal(pickNode(ids, undefined, null, "ZZ"), "A1", "no wish is known: the first node");
  assert.equal(pickNode(ids), "A1");
  assert.equal(pickNode([], "A1"), null, "a stack of pending steps has nothing to select");
  assert.equal(pickNode(["toString"], "constructor"), "toString");
});
