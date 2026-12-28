const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
const { linesOf, hunkGaps, fileOrder } = load(["linesOf", "hunkGaps", "fileOrder"], "AntiqueSteps/js/files.js");

test("linesOf: a file's lines from the table, without the empty one after its last newline", () => {
  // the example of tests/test_page.py: "one\ntwo\nthree\n" and "one\nnew\nthree\n"
  const lines = ["one", "two", "three", "", "new", "a\rb\u2028c"], of = (...runs) => [...linesOf(lines, runs)];
  assert.deepEqual(of(0, 4), ["one", "two", "three"]);
  assert.deepEqual(of(0, 1, 4, 1, 2, 2), ["one", "new", "three"]);
  assert.deepEqual(of(0, 2), ["one", "two"], "no newline at the end");
  assert.deepEqual(of(3, 1), [""], "an empty file");
  assert.deepEqual(of(0, 1, 3, 1, 3, 1), ["one", ""], "a blank last line stays");
  assert.deepEqual(of(5, 1, 3, 1), ["a\rb\u2028c"], "only \\n ends a line");
});

const h = t => ({ k: "h", t }), ctx = { k: " ", t: "x" };

test("hunkGaps: lines between hunks and after the last one, with old = new + off", () => {
  // the first hunk adds a line (old 1-8 is new 1-9), so new 10-22 are old 9-21 above the second hunk, and 26-31 below it
  const rows = [h("@@ -1,8 +1,9 @@"), ctx, ctx, h("@@ -22,3 +23,3 @@ fn"), ctx];
  assert.deepEqual(hunkGaps(rows, 31), [{ before: 3, a: 10, b: 22, off: -1 }, { before: 5, a: 26, b: 31, off: -1 }]);
});

test("hunkGaps: a zero-length side starts after its line, not on it", () => {
  // old file of 14 lines, diffed with no context: 3 lines inserted at the top (-0,0 +1,3), old 5-6 deleted after new 7
  // (-5,2 +7,0), old 10-11 changed (-10,2 +11,2); the new file has 15 lines
  const rows = [h("@@ -0,0 +1,3 @@"), ctx, ctx, ctx, h("@@ -5,2 +7,0 @@"), h("@@ -10,2 +11,2 @@"), ctx, ctx];
  assert.deepEqual(hunkGaps(rows, 15), [
    { before: 4, a: 4, b: 7, off: -3 },    // new 4-7 are old 1-4
    { before: 5, a: 8, b: 10, off: -1 },   // new 8-10 are old 7-9: the two deleted lines are gone
    { before: 8, a: 13, b: 15, off: -1 }]);
});

test("hunkGaps: nothing hidden, nothing returned", () => {
  assert.deepEqual(hunkGaps([h("@@ -1,2 +1,2 @@"), ctx, ctx], 2), []);
  assert.deepEqual(hunkGaps([], 0), []);
});

test("hunkGaps: a file with no hunks (a pure rename) has all its lines hidden below", () => {
  assert.deepEqual(hunkGaps([], 3), [{ before: 0, a: 1, b: 3, off: 0 }]);
});

test("fileOrder: files that code moves between sit together, heaviest pair first; the others keep git's order above", () => {
  const mv = (from, to, len) => ({ from: [from, 0], to: [to, 0], len });
  assert.deepEqual(fileOrder(4, [], false), [0, 1, 2, 3]);
  assert.deepEqual(fileOrder(5, [mv(0, 4, 3), mv(1, 3, 9)], false), [2, 1, 3, 0, 4]);
  // a file with a placed partner goes next to it
  assert.deepEqual(fileOrder(5, [mv(0, 4, 9), mv(4, 2, 3)], false), [1, 3, 0, 4, 2]);
  assert.deepEqual(fileOrder(5, [mv(0, 4, 9)], true), [0, 1, 2, 3, 4]);
});

test("fileOrder: of a file split into many, or many merged into one, the piece with the most moved lines sits nearest", () => {
  const mv = (from, to, len) => ({ from: [from, 0], to: [to, 0], len });
  assert.deepEqual(fileOrder(4, [mv(0, 1, 3), mv(0, 2, 9), mv(0, 3, 6)], false), [0, 2, 3, 1]);
  assert.deepEqual(fileOrder(4, [mv(0, 3, 3), mv(1, 3, 9), mv(2, 3, 6)], false), [0, 2, 1, 3]);
  // pieces of the same weight keep git's order
  assert.deepEqual(fileOrder(4, [mv(0, 1, 9), mv(0, 2, 9), mv(0, 3, 9)], false), [0, 1, 2, 3]);
  assert.deepEqual(fileOrder(4, [mv(0, 3, 9), mv(1, 3, 9), mv(2, 3, 9)], false), [0, 1, 2, 3]);
  // a lighter piece goes past the heavier ones, not past what they are linked to
  assert.deepEqual(fileOrder(4, [mv(0, 1, 9), mv(1, 2, 6), mv(0, 3, 3)], false), [0, 1, 3, 2]);
});
