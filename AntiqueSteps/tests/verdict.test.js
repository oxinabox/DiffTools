const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
const { VERDICTS, verdictProblem, verdictOk, mkVerdict, tipsOf, changedTips, staleLabel, shownVerdict, reconfirm, toneOf } =
  load(["VERDICTS", "verdictProblem", "verdictOk", "mkVerdict", "tipsOf", "changedTips", "staleLabel", "shownVerdict", "reconfirm", "toneOf"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js");

// A stack A1 <- B1 <- C1 (and A1 <- A2): nodes as the page has them, a table of {tip, parents}.
const stack = tips => { const t = Object.create(null); for (const [id, parents] of [["A1", []], ["B1", ["A1"]], ["C1", ["B1"]], ["A2", ["A1"]]]) if (id in tips) t[id] = { tip: tips[id], parents }; return t; };
const T0 = { A1: "a1aaaaaaaaaaaaaa", B1: "b1bbbbbbbbbbbbbb", C1: "c1cccccccccccccc", A2: "a2aaaaaaaaaaaaaa" };
const rec = (node, verdict, extra = {}) => ({ node, verdict, blocking: false, tips: { ...tipsOf(node, stack(T0)) }, author: "u1", at: 100, batch: "b1", sent: 100, ...extra });

test("tipsOf: the node's tip and every ancestor's, nothing from siblings", () => {
  assert.deepEqual({ ...tipsOf("C1", stack(T0)) }, { C1: T0.C1, B1: T0.B1, A1: T0.A1 });
  assert.deepEqual({ ...tipsOf("A1", stack(T0)) }, { A1: T0.A1 });
});

test("tipsOf: ids like toString and constructor are plain keys", () => {
  const nodes = Object.assign(Object.create(null), { toString: { tip: "t1", parents: [] }, constructor: { tip: "t2", parents: ["toString"] } });
  assert.deepEqual({ ...tipsOf("constructor", nodes) }, { constructor: "t2", toString: "t1" });
});

test("a verdict is approve, changes or comment; approve is never blocking; anything else is refused", () => {
  assert.deepEqual(VERDICTS, ["approve", "changes", "comment"]);
  for (const [verdict, blocking] of [["changes", true], ["changes", false], ["comment", true], ["comment", false], ["approve", false]]) assert.equal(verdictProblem({ verdict, blocking }), null, verdict + blocking);
  assert.match(verdictProblem({ verdict: "approve", blocking: true }), /approval is never blocking/);
  for (const verdict of ["", "Approve", "reject", undefined, null, "__proto__", "toString"]) assert.match(verdictProblem({ verdict, blocking: false }), /unknown verdict/, String(verdict));
  for (const blocking of [undefined, null, "true", 1]) assert.match(verdictProblem({ verdict: "changes", blocking }), /blocking/, String(blocking));
  assert.throws(() => mkVerdict({ node: "A1", verdict: "approve", blocking: true, tips: {}, author: "u1", at: 1 }), /never blocking/);
  assert.throws(() => mkVerdict({ node: "A1", verdict: "nope", blocking: false, tips: {}, author: "u1", at: 1 }), /unknown verdict/);
});

test("mkVerdict gives the draft record: kind, node, verdict, blocking, a copy of the tips, author, time", () => {
  const tips = { A1: "x" }, v = mkVerdict({ node: "A1", verdict: "changes", blocking: true, tips, author: undefined, at: 5, junk: 1 });
  assert.deepEqual(v, { kind: "verdict", node: "A1", verdict: "changes", blocking: true, tips: { A1: "x" }, author: null, at: 5 });
  tips.A1 = "y"; assert.equal(v.tips.A1, "x");
});

test("verdictOk is the shape of a shared row: a wrong one is not a verdict", () => {
  const ok = { node: "A1", verdict: "changes", blocking: true, tips: { A1: "x" }, author: null, at: 1, batch: "b1", sent: 2 };
  assert.equal(verdictOk(ok), true);
  assert.equal(verdictOk({ ...ok, author: "u1" }), true);
  for (const bad of [{ node: 3 }, { verdict: "x" }, { blocking: "yes" }, { verdict: "approve", blocking: true }, { tips: null }, { tips: [] }, { tips: { A1: 5 } }, { author: {} }, { at: "1" }, { batch: 1 }, { sent: "1" }])
    assert.equal(verdictOk({ ...ok, ...bad }), false, JSON.stringify(bad));
});

test("current verdict: the newest submitted batch that has one for the node wins", () => {
  const rows = [rec("A1", "approve", { batch: "b1", sent: 10 }), rec("A1", "changes", { batch: "b2", sent: 20 }), rec("B1", "comment", { batch: "b1", sent: 10 })];
  const now = tipsOf("A1", stack(T0));
  assert.equal(shownVerdict("A1", rows, undefined, now).verdict, "changes");
  assert.equal(shownVerdict("B1", rows, undefined, tipsOf("B1", stack(T0))).verdict, "comment");
  assert.equal(shownVerdict("C1", rows, undefined, tipsOf("C1", stack(T0))), null, "no verdict yet");
  assert.equal(shownVerdict("A1", [...rows].reverse(), undefined, now).verdict, "changes", "whatever order the rows come in");
});

test("a later batch with no verdict for a node leaves the older verdict current", () => {
  const rows = [rec("A1", "approve", { batch: "b1", sent: 10 }), rec("B1", "changes", { batch: "b2", sent: 20 })];   // b2 says nothing of A1
  assert.equal(shownVerdict("A1", rows, undefined, tipsOf("A1", stack(T0))).verdict, "approve");
});

test("a draft is shown on top of the submitted verdict, marked as a draft; the submitted one says submitted", () => {
  const rows = [rec("A1", "approve")], draft = { kind: "verdict", ...rec("A1", "changes", { blocking: true }) }, now = tipsOf("A1", stack(T0));
  assert.deepEqual([shownVerdict("A1", rows, draft, now).source, shownVerdict("A1", rows, draft, now).verdict, shownVerdict("A1", rows, draft, now).blocking], ["draft", "changes", true]);
  assert.equal(shownVerdict("A1", rows, undefined, now).source, "submitted");
  assert.equal(shownVerdict("A1", [], draft, now).source, "draft");
});

test("stale: the node's own tip changed", () => {
  const r = rec("B1", "approve"), now = tipsOf("B1", stack({ ...T0, B1: "b1NEWNEWNEWNEWNE" }));
  const s = shownVerdict("B1", [r], undefined, now);
  assert.equal(s.stale, true);
  assert.deepEqual(s.changes, [{ id: "B1", was: T0.B1, now: "b1NEWNEWNEWNEWNE" }]);
});

test("stale: an ancestor's tip changed (the node's own did not)", () => {
  const now = tipsOf("C1", stack({ ...T0, A1: "a1NEWNEWNEWNEWNE" })), s = shownVerdict("C1", [rec("C1", "approve")], undefined, now);
  assert.equal(s.stale, true);
  assert.deepEqual(s.changes, [{ id: "A1", was: T0.A1, now: "a1NEWNEWNEWNEWNE" }]);
});

test("stale: an ancestor branch is gone from the stack", () => {
  const nodes = stack(T0); nodes.C1.parents = [];   // B1 and A1 are no longer under C1
  const s = shownVerdict("C1", [rec("C1", "changes")], undefined, tipsOf("C1", nodes));
  assert.equal(s.stale, true);
  assert.deepEqual(s.changes.map(c => [c.id, c.now]), [["B1", null], ["A1", null]]);
});

test("stale: an ancestor that was not one when the verdict was set", () => {
  const nodes = stack(T0), r = rec("B1", "approve"); nodes.B1.parents = ["A1", "A2"];
  assert.deepEqual(shownVerdict("B1", [r], undefined, tipsOf("B1", nodes)).changes, [{ id: "A2", was: null, now: T0.A2 }]);
});

test("nothing changed: fresh, no changes, no label", () => {
  const s = shownVerdict("C1", [rec("C1", "approve")], undefined, tipsOf("C1", stack(T0)));
  assert.deepEqual([s.stale, s.changes, staleLabel(s.changes, "C1")], [false, [], ""]);
  assert.deepEqual(changedTips({ tips: { C1: "x" } }, { C1: "x" }), []);
});

test("a republish with new tips keeps the verdict, stale, with the tips it was set on", () => {
  const r = rec("B1", "changes", { blocking: true }), now = tipsOf("B1", stack({ ...T0, B1: "b1NEWNEWNEWNEWNE" }));
  const s = shownVerdict("B1", [r], undefined, now);
  assert.deepEqual([s.verdict, s.blocking, s.stale, s.source], ["changes", true, true, "submitted"], "remembered, not dropped");
  assert.deepEqual(s.tips, r.tips, "with its old tips");
  assert.notEqual(s.tips, now);
});

test("the stale label says where it was set and what it is now: 'stale: set at abc, now def'", () => {
  const short = s => s.slice(0, 9);
  assert.equal(staleLabel([{ id: "B1", was: T0.B1, now: "b1NEWNEWNEWNEWNE" }], "B1"), `stale: set at ${short(T0.B1)}, now ${short("b1NEWNEWNEWNEWNE")}`);
  assert.equal(staleLabel([{ id: "A1", was: T0.A1, now: "n".repeat(16) }], "C1"), `stale: A1: set at ${short(T0.A1)}, now nnnnnnnnn`);
  assert.equal(staleLabel([{ id: "B1", was: T0.B1, now: null }], "C1"), `stale: B1: set at ${short(T0.B1)}, now gone`);
  assert.match(staleLabel([{ id: "A2", was: null, now: T0.A2 }], "B1"), /A2 was not an ancestor/);
});

test("confirm again: the same verdict with the current tips, a new time", () => {
  const r = rec("B1", "changes", { blocking: true }), now = tipsOf("B1", stack({ ...T0, B1: "b1NEWNEWNEWNEWNE" })), v = reconfirm(r, now, "u2", 777);
  assert.deepEqual(v, { kind: "verdict", node: "B1", verdict: "changes", blocking: true, tips: { ...now }, author: "u2", at: 777 });
  assert.equal(shownVerdict("B1", [], v, now).stale, false, "as a draft it is fresh");
});

test("the tone comes only from the person's verdict: none and comment are neutral", () => {
  assert.deepEqual([null, { verdict: "approve" }, { verdict: "changes" }, { verdict: "comment" }].map(toneOf), ["idle", "ok", "warn", "idle"]);
});
