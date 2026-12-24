const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
const { anchorKey, place, unsent } = load(["anchorKey", "place", "unsent"], "AntiqueSteps/js/line.js");

const at = { tip: "t1", path: "a.py", side: "new", line: 7, text: "x = 1" };

test("anchorKey: node tip + path + side + line + line text, and nothing else", () => {
  assert.equal(anchorKey(at), anchorKey({ ...at, id: "row-5", extra: 1 }));
  for (const change of [{ tip: "t2" }, { path: "b.py" }, { side: "old" }, { line: 8 }, { text: "x = 2" }])
    assert.notEqual(anchorKey({ ...at, ...change }), anchorKey(at), JSON.stringify(change));
});

test("anchorKey: the same text on two lines, and the old and new side of one line number, are four different keys", () => {
  const keys = [{}, { line: 9 }, { side: "old" }, { side: "old", line: 9 }].map(c => anchorKey({ ...at, ...c }));
  assert.equal(new Set(keys).size, 4);
});

test("anchorKey: parts cannot run together, and unicode is kept", () => {
  assert.notEqual(anchorKey({ ...at, path: "a", text: "b\u0000c" }), anchorKey({ ...at, path: "a\u0000b", text: "c" }));
  assert.notEqual(anchorKey({ ...at, path: 'a","b', text: "c" }), anchorKey({ ...at, path: "a", text: 'b","c' }));
  const k = anchorKey({ ...at, text: "caf\u00e9 \ud83d\ude00 \u4e2d" });
  assert.ok(k.includes("caf\u00e9 \ud83d\ude00 \u4e2d"));
  assert.notEqual(k, anchorKey({ ...at, text: "cafe\u0301 \ud83d\ude00 \u4e2d" }));   // e + combining acute is not the precomposed e-acute
});

const rows = (path, side, ...texts) => texts.map((text, i) => ({ path, side, line: i + 1, text }));

test("place: the same line still there is found exactly, even when the text occurs on other lines", () => {
  const all = rows("a.py", "new", "}", "x", "}", "y", "}");
  assert.equal(place({ path: "a.py", side: "new", line: 3, text: "}" }, all), all[2]);
  assert.equal(place({ path: "a.py", side: "new", line: 5, text: "}" }, all), all[4]);
});

test("place: a moved line is found at its new number (the nearest line with the same text)", () => {
  const all = rows("a.py", "new", "a", "b", "c", "}", "d", "}", "e", "f", "}");
  // was line 7; "}" is now on 4, 6 and 9: 6 is the nearest
  assert.equal(place({ path: "a.py", side: "new", line: 7, text: "}" }, all), all[5]);
  // equally near: the earlier one
  assert.equal(place({ path: "a.py", side: "new", line: 5, text: "}" }, all), all[3]);
  assert.equal(place({ path: "a.py", side: "new", line: 5, text: "}" }, [...all].reverse()), all[3]);   // whatever order the rows come in
});

test("place: an edited line, a line of another path or side, and a deleted file are outdated (null)", () => {
  const all = [...rows("a.py", "new", "x = 2", "y"), ...rows("a.py", "old", "x = 1"), ...rows("b.py", "new", "x = 1")];
  assert.equal(place({ path: "a.py", side: "new", line: 1, text: "x = 1" }, all), null);   // edited
  assert.equal(place({ path: "a.py", side: "new", line: 1, text: "x = 1" }, [...rows("b.py", "new", "x = 1")]), null);   // a.py no longer in the diff
  assert.equal(place({ path: "c.py", side: "new", line: 1, text: "y" }, all), null);   // deleted file
  assert.equal(place({ path: "a.py", side: "old", line: 1, text: "y" }, all), null);   // the text is there, on the other side
  assert.equal(place({ path: "a.py", side: "new", line: 1, text: "x = 1" }, []), null);
});

test("unsent: a draft the shared rows already hold (Submit wrote it but its delete failed) is not counted or shown", () => {
  const drafts = [{ id: "d1", at: 1 }, { id: "d2", at: 2 }, { id: "d3", at: 3 }];
  assert.deepEqual(unsent(drafts, [{ id: "d2-2" }, { id: "other" }]), [drafts[0], drafts[2]]);
  assert.deepEqual(unsent([{ id: "d2", at: 9 }], [{ id: "d2-2" }]), [{ id: "d2", at: 9 }], "reworded since it was sent: a draft again");
  assert.deepEqual(unsent([], [{ id: "d2-2" }]), []);
  assert.deepEqual(unsent(drafts, []), drafts);
});

test("unsent: a verdict draft is a draft too, hidden once a shared verdict row of the same node, author and time holds it (not a comment row of the same id)", () => {
  const v = { id: "v-A1", kind: "verdict", node: "A1", at: 5, author: "u1" };
  assert.deepEqual(unsent([v], [], []), [v]);
  assert.deepEqual(unsent([v], [{ id: "v-A1" }], []), [v], "a comment row's id says nothing of a verdict");
  assert.deepEqual(unsent([v], [], [{ node: "A1", at: 5, author: "u1" }]), []);
  for (const other of [{ node: "B1" }, { at: 6 }, { author: "u2" }]) assert.deepEqual(unsent([v], [], [{ node: "A1", at: 5, author: "u1", ...other }]), [v], "a verdict set again is a new draft: " + JSON.stringify(other));
  assert.deepEqual(unsent([v, { id: "d1", at: 1 }], [{ id: "d1-1" }]), [v], "without a list of verdict rows, as before");
});
