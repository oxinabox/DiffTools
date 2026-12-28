// Read marks, the pure part (js/mark.js): what a mark's row is called and holds, whether it is unset, fresh or stale, and how many of a node's files are viewed.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
const { nodeMark, fileMark, markAt, sidesOf, markOk, nodeState, fileState, progress, progressText, tipsOf } =
  load(["nodeMark", "fileMark", "markAt", "sidesOf", "markOk", "nodeState", "fileState", "progress", "progressText", "tipsOf"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/mark.js");
const O = "0".repeat(40), A = "a".repeat(40), B = "b".repeat(40), C = "c".repeat(40);
const sec = (path, old, new_, body = "@@ -1 +1 @@\n-x\n+y\n", head = "", from = path) => `diff --git a/${from} b/${path}\n${head}${old ? `index ${old}..${new_} 100644\n--- a/${from}\n+++ b/${path}\n` : ""}${body}`;
const plain = o => JSON.parse(JSON.stringify(o));

test("a mark's id: one per node and one per file of a node, only letters, digits, . _ and -, never the same for two files", () => {
  assert.equal(nodeMark("A1"), "n_A1");
  assert.equal(fileMark("A1", "src/foo.py"), "f_A1_src_2f_foo.py");
  const paths = ["a/b", "a_b", "a_2f_b", "a-b", "a.b", "a b", "a%2Fb", "ä/b", "😁", "..", "__x__", "A/b"], ids = paths.map(p => fileMark("A1", p));
  assert.equal(new Set(ids).size, paths.length, ids.join(" "));
  for (const id of ids) assert.match(id, /^[A-Za-z0-9._-]+$/);
  assert.notEqual(fileMark("A", "1/x"), fileMark("A-1", "x"));
  assert.notEqual(fileMark("A1", "x"), nodeMark("A1"));
});

test("an id is at most 200 bytes whatever the path or the node, and long paths that differ only at the end keep apart", () => {
  const long = "déjà/vu/".repeat(60), ids = [long + "a", long + "b", long, "x".repeat(400)].map(p => fileMark("A1", p)).concat(nodeMark("N".repeat(300)));
  for (const id of ids) assert.match(id, /^[A-Za-z0-9._~-]{1,200}$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!fileMark("A1", "a~b").includes("~"), "a shortened id has a ~, which no other id has");
});

test("markAt: a row counts only for the node and path it names, so two files that shared an id would not share a tick", () => {
  const row = { node: "A1", path: "a", old: A, new: B, at: 1 }, recOf = () => row;
  assert.equal(markAt(recOf, "A1", "a"), row); assert.equal(markAt(recOf, "A1", "b"), null); assert.equal(markAt(recOf, "B1", "a"), null); assert.equal(markAt(recOf, "A1"), null);
  assert.equal(markAt(() => undefined, "A1", "a"), null); assert.equal(markAt(() => ({ node: "A1", tips: {}, at: 1 }), "A1").node, "A1");
});

test("sidesOf: the two blobs of every file box of a diff; new, deleted, binary, renamed and mode-only files; generated ones are left out", () => {
  const diff = sec("edit.py", A, B) + sec("new.py", O, B, undefined, "new file mode 100644\n") + sec("gone.py", A, O, undefined, "deleted file mode 100644\n") +
    sec("pic.png", A, C, "Binary files a/pic.png and b/pic.png differ\n") + sec("to.py", B, C, undefined, "similarity index 90%\nrename from from.py\nrename to to.py\n", "from.py") +
    sec("pure.py", "", "", "", "similarity index 100%\nrename from p.py\nrename to pure.py\n", "p.py") + sec("gen/x.lock", A, B);
  assert.deepEqual(plain(sidesOf(diff, ["gen/x.lock"])), { "edit.py": { old: A, new: B }, "new.py": { old: O, new: B + "\nnew file mode 100644" }, "gone.py": { old: A, new: O }, "pic.png": { old: A, new: C }, "to.py": { old: B, new: C }, "pure.py": { old: "", new: "similarity index 100%\nrename from p.py\nrename to pure.py" } });
  assert.deepEqual(plain(sidesOf("")), {});
});

test("a file git names no blobs for (a pure rename, a chmod) is told by what git says of it: another source or another mode is stale, its place in the diff is not", () => {
  const pure = from => `diff --git a/${from} b/b.py\nsimilarity index 100%\nrename from ${from}\nrename to b.py\n`, mode = (o, n) => `diff --git a/run.sh b/run.sh\nold mode ${o}\nnew mode ${n}\n`, side = (d, p) => sidesOf(d)[p];
  const st = (was, now, p) => fileState({ node: "A1", path: p, ...side(was, p), at: 1 }, side(now, p));
  assert.equal(st(pure("a.py"), pure("c.py"), "b.py"), "stale"); assert.equal(st(pure("a.py"), pure("a.py") + sec("z", A, B), "b.py"), "fresh");
  assert.equal(st(mode(100644, 100755), mode(100755, 100644), "run.sh"), "stale"); assert.equal(st(mode(100644, 100755), sec("z", A, B) + mode(100644, 100755), "run.sh"), "fresh");
});

test("a later commit that changes only the mode makes the tick stale, also when the diff has other changes in that file, or the file is new or renamed; other header lines do not count", () => {
  const st = (was, now) => fileState({ node: "A1", path: "run.sh", ...sidesOf(sec("run.sh", A, B, undefined, was))["run.sh"], at: 1 }, sidesOf(sec("run.sh", A, B, undefined, now))["run.sh"]), chmod = "old mode 100644\nnew mode 100755\n", ren = n => `similarity index ${n}%\nrename from r.sh\nrename to run.sh\n`;
  assert.equal(st("", chmod), "stale"); assert.equal(st(chmod, ""), "stale", "and taken back"); assert.equal(st(chmod, chmod), "fresh");
  assert.equal(st("new file mode 100644\n", "new file mode 100755\n"), "stale"); assert.equal(st(ren(90), chmod + ren(90)), "stale");
  assert.equal(st(ren(90), ren(91)), "fresh"); assert.deepEqual(plain(sidesOf(sec("run.sh", A, B))), { "run.sh": { old: A, new: B } });
});

test("sidesOf reads the header only: an 'index' line in the code is code; a path like toString is a plain key", () => {
  assert.deepEqual(plain(sidesOf(sec("a.txt", A, B, `@@ -1 +1 @@\n index ${C}..${C} 100644\nindex ${C}..${C} 100644\n`))), { "a.txt": { old: A, new: B } });
  assert.equal(sidesOf(sec("a.txt", A, B)).toString, undefined);
  assert.deepEqual(plain(sidesOf(sec("toString", A, B))), { toString: { old: A, new: B } });
});

test("sidesOf: a type change is two sections of one path (a deletion, then a new file): the first old side and the last new one", () => {
  assert.deepEqual(plain(sidesOf(sec("link", A, O, undefined, "deleted file mode 120000\n") + sec("link", O, B, undefined, "new file mode 100644\n"))), { link: { old: A, new: B + "\nnew file mode 100644" } });
});

test("a file tick: unset, fresh on both blobs it was set on, stale when either side differs; changed and changed back is fresh again", () => {
  const t = { old: A, new: B, at: 1 };
  assert.equal(fileState(undefined, { old: A, new: B }), "unset"); assert.equal(fileState(null, { old: A, new: B }), "unset");
  assert.equal(fileState(t, { old: A, new: B }), "fresh");
  assert.equal(fileState(t, { old: A, new: C }), "stale", "the branch changed the file");
  assert.equal(fileState(t, { old: C, new: B }), "stale", "a parent changed the side it is compared with, so the diff shown is another");
  assert.equal(fileState(t, { old: A, new: B }), "fresh", "changed back");
  assert.equal(fileState({ old: "", new: "", at: 1 }, { old: "", new: "" }), "fresh", "a pure rename has no blobs named, and no lines");
});

test("a node mark follows the verdicts' stale rule: its own tip, an ancestor's, an ancestor gone or new", () => {
  const nodes = (tips, parents = { A1: [], B1: ["A1"] }) => Object.fromEntries(Object.entries(tips).map(([id, tip]) => [id, { tip, parents: parents[id] ?? [] }]));
  const now = tipsOf("B1", nodes({ A1: A, B1: B })), rec = { tips: { ...now }, at: 1 };
  assert.deepEqual(nodeState(undefined, now), { state: "unset", changes: [] });
  assert.deepEqual(nodeState(rec, now), { state: "fresh", changes: [] });
  for (const [then, ids] of [[nodes({ A1: A, B1: C }), ["B1"]], [nodes({ A1: C, B1: B }), ["A1"]], [nodes({ A1: C, B1: C }), ["B1", "A1"]], [nodes({ B1: B }), ["A1"]], [nodes({ A1: A, B1: B }, { B1: [] }), ["A1"]], [nodes({ A1: A, B1: B, X: C }, { B1: ["A1", "X"] }), ["X"]]]) {
    const s = nodeState(rec, tipsOf("B1", then));
    assert.deepEqual([s.state, s.changes.map(c => c.id).sort()], ["stale", [...ids].sort()]);
  }
});

test("progress: fresh ticks over the files shown; stale ticks and other nodes' are not counted, nor is a tick of a file no longer in the diff", () => {
  const sides = sidesOf(sec("a", A, B) + sec("b", A, B) + sec("c", A, B) + sec("gen", A, B), ["gen"]);
  const rows = { ...Object.fromEntries([["A1", "a", B], ["A1", "b", C], ["B1", "c", B], ["A1", "gen", B], ["A1", "gone", B]].map(([node, path, new_]) => [fileMark(node, path), { node, path, old: A, new: new_, at: 1 }])), [nodeMark("A1")]: { node: "A1", tips: { A1: A }, at: 1 } };
  assert.deepEqual(progress("A1", sides, id => rows[id]), { n: 1, m: 3 });
  assert.deepEqual(progress("A1", sidesOf(""), id => rows[id]), { n: 0, m: 0 }, "a node with no files");
  // renamed in a later commit: the new path has not been viewed, and the old one is not in the diff
  assert.deepEqual(progress("A1", sidesOf(sec("a2", A, B, undefined, "", "a")), id => rows[id]), { n: 0, m: 1 });
});

test("progressText: n of m files viewed; before the marks are read only how many files there are", () => {
  assert.equal(progressText({ n: 2, m: 7 }, true), "2 of 7 files viewed"); assert.equal(progressText({ n: 0, m: 1 }, true), "0 of 1 file viewed");
  assert.equal(progressText({ n: 0, m: 0 }, true), "no files to view"); assert.equal(progressText({ n: 0, m: 0 }, false), "no files to view");
  assert.equal(progressText({ n: 0, m: 7 }, false), "7 files"); assert.equal(progressText({ n: 0, m: 1 }, false), "1 file");
});

test("markOk is the shape of a mark's row, by its id: a wrong one is not a mark", () => {
  const file = { id: "f_A1_x", node: "A1", path: "x", old: A, new: B, at: 1 }, node = { id: "n_A1", node: "A1", tips: { A1: A }, at: 1 };
  assert.equal(markOk(file), true); assert.equal(markOk(node), true);
  for (const bad of [{ old: 1 }, { new: undefined }, { at: "1" }, { id: "n_A1" }, { id: "x" }, { node: 1 }, { path: undefined }]) assert.equal(markOk({ ...file, ...bad }), false, JSON.stringify(bad));
  for (const bad of [{ tips: null }, { tips: [] }, { tips: { A1: 5 } }, { at: undefined }, { id: "f_A1_x" }, { node: undefined }]) assert.equal(markOk({ ...node, ...bad }), false, JSON.stringify(bad));
});
