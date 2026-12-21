const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("../AntiqueSteps/tests/load.js");
const { parse, findMoves } = load(["parse", "findMoves"], "shared/diff.js");

const rows = f => f.rows.map(r => [r.k, r.t, r.o, r.n]);

test("parse: skips the file headers, numbers rows from the hunk header, tags new and deleted files", () => {
  const files = parse([
    "diff --git a/a.txt b/a.txt", "index 1..2 100644", "--- a/a.txt", "+++ b/a.txt", "@@ -3,2 +3,2 @@ fn",
    " keep", "-old", "+new", "diff --git a/n.txt b/n.txt", "new file mode 100644", "index 0..3", "--- /dev/null", "+++ b/n.txt",
    "@@ -0,0 +1 @@", "+hello", "diff --git a/d.txt b/d.txt", "deleted file mode 100644", "@@ -1 +0,0 @@", "-bye"].join("\n"));
  assert.deepEqual(files.map(f => [f.path, f.tag]), [["a.txt", "edit"], ["n.txt", "new"], ["d.txt", "deleted"]]);
  assert.deepEqual(rows(files[0]), [["h", "@@ -3,2 +3,2 @@ fn", undefined, undefined], [" ", "keep", 3, 3], ["-", "old", 4, undefined], ["+", "new", undefined, 4]]);
  assert.deepEqual(rows(files[1]).slice(1), [["+", "hello", undefined, 1]]);
  assert.deepEqual(rows(files[2]).slice(1), [["-", "bye", 1, undefined]]);
});

test("parse: content lines that look like file headers ('-- note' removed, '++x' added) are rows, and numbering stays right", () => {
  const [f] = parse(["diff --git a/q.sql b/q.sql", "index 1..2 100644", "--- a/q.sql", "+++ b/q.sql", "@@ -1,3 +1,3 @@",
    " a", "--- note", "+++x", " b"].join("\n"));
  assert.deepEqual(rows(f).slice(1), [[" ", "a", 1, 1], ["-", "-- note", 2, undefined], ["+", "++x", undefined, 2], [" ", "b", 3, 3]]);
});

test("parse: a rename with no hunk is one file with no rows", () => {
  const files = parse("diff --git a/old.txt b/new.txt\nsimilarity index 100%\nrename from old.txt\nrename to new.txt\n");
  assert.deepEqual(files.map(f => [f.path, f.tag, f.rows.length]), [["new.txt", "edit", 0]]);
});

test("parse: a '\\ No newline at end of file' marker is not a row", () => {
  const [f] = parse("diff --git a/a b/a\n@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+y\n\\ No newline at end of file\n");
  assert.deepEqual(rows(f).map(r => r[1]), ["@@ -1 +1 @@", "x", "y"]);
});

test("findMoves: BrightFlow's example diff holds one 12-line move (its 13th removed line is not re-added)", () => {
  const diff = fs.readFileSync(path.join(__dirname, "..", "BrightFlow", "example", "move.diff"), "utf8");
  const moves = findMoves(parse(diff));
  assert.equal(moves.length, 1);
  assert.equal(moves[0].len, 12);
  assert.equal(moves[0].dest, "src/fixtures.jl");
});

const moveDiff = (n = 6, to = "b.txt") => {
  const lines = Array.from({ length: n }, (_, i) => `a line of text number ${i}`);
  return `diff --git a/a.txt b/a.txt\n@@ -1,${n} +0,0 @@\n${lines.map(l => "-" + l).join("\n")}\ndiff --git a/${to} b/${to}\n@@ -0,0 +1,${n} @@\n${lines.map(l => "+" + l).join("\n")}\n`;
};

test("findMoves: a run of 5 or more removed lines re-added in another file is a move, and its rows are marked", () => {
  const files = parse(moveDiff(6));
  assert.deepEqual(findMoves(files).map(m => [m.from, m.to, m.len, m.dest]), [[[0, 1], [1, 1], 6, "b.txt"]]);
  assert.ok(files[0].rows.slice(1).every(r => r.mv) && files[1].rows.slice(1).every(r => r.mv));
});

test("findMoves: 4 lines are too few, and a file with its rows blanked (a generated file) receives no move", () => {
  assert.deepEqual(findMoves(parse(moveDiff(4))), []);
  assert.deepEqual(findMoves(parse(moveDiff(6)).map((f, i) => i ? { ...f, rows: [] } : f)), []);
});

// A block whose first or last lines are short and not in the target: the move must cover only the matched span,
// so its rows exist (draw() reads them) and are a removed row and an added row.
const shortEnds = (head, tail) => {
  const body = Array.from({ length: 20 }, (_, i) => `a line of text number ${i}`);
  const gone = [...head, ...body, ...tail];
  return `diff --git a/a.txt b/a.txt\n@@ -1,${gone.length} +0,0 @@\n${gone.map(l => "-" + l).join("\n")}\ndiff --git a/b.txt b/b.txt\n@@ -0,0 +1,20 @@\n${body.map(l => "+" + l).join("\n")}\n`;
};
const inRange = (files, moves) => moves.every(m => Array.from({ length: m.len }, (_, x) =>
  files[m.from[0]].rows[m.from[1] + x]?.k === "-" && files[m.to[0]].rows[m.to[1] + x]?.k === "+").every(Boolean));

test("findMoves: a block whose first lines are short and not in the target moves only its matched span", () => {
  const files = parse(shortEnds(["", "}"], []));
  const moves = findMoves(files);
  assert.deepEqual(moves.map(m => [m.from, m.to, m.len]), [[[0, 3], [1, 1], 20]]);
  assert.ok(inRange(files, moves));
  assert.ok(!files[0].rows[1].mv && !files[0].rows[2].mv && files[0].rows[3].mv);
});

test("findMoves: a block whose last lines are short and not in the target moves only its matched span", () => {
  const files = parse(shortEnds([], ["", "}"]));
  const moves = findMoves(files);
  assert.deepEqual(moves.map(m => [m.from, m.to, m.len]), [[[0, 1], [1, 1], 20]]);
  assert.ok(inRange(files, moves));
  assert.ok(files[0].rows.slice(1, 21).every(r => r.mv) && !files[0].rows[21].mv && !files[0].rows[22].mv);
});
