// What the page shows of this tab's own writes (js/writes.js) once one has failed: what was there before, until a confirmed snapshot says what the db holds.
const test = require("node:test"), assert = require("node:assert/strict"), { load } = require("./load.js");
const { acks, ACK_MS } = load(["acks", "ACK_MS"], "AntiqueSteps/js/writes.js");
const row = (id, at) => ({ id, at }), OLD = row("a", 1), NEW = row("a", 2);
const start = () => { const o = { list: null, done: 0 }; o.a = acks((x, y) => x.at === y.at, l => { o.list = l; }); o.snap = (l, p) => { o.list = o.a.snap(l, p); }; o.fail = (r, was) => o.a.failed("a", r, was, () => o.done++); return o; };

test("a write refused: what was there shows, also while a snapshot still holds the write as pending; a snapshot without it says nothing new", () => {
  for (const [asked, was] of [[NEW, OLD], [NEW, null], [null, OLD]]) {
    const o = start(), before = was ? [was] : [], after = asked ? [asked] : [];
    o.snap(before, false); o.snap(after, true); assert.deepEqual(o.list, after);
    assert.equal(o.fail(asked, was), false); assert.deepEqual(o.list, before, "at once");
    o.snap(after, true); assert.deepEqual(o.list, before, "its own pending write proves nothing"); o.snap(before, false); assert.deepEqual([o.list, o.done], [before, 0]);
  }
});

test("a write that landed although its answer was an error: known at once when the last snapshot has it confirmed, else when one does", () => {
  const a = start(); a.snap([], false); a.snap([NEW], true); a.snap([NEW], false); assert.equal(a.fail(NEW, null), true, "no error at all"); assert.deepEqual(a.list, [NEW]);
  for (const p of [false, undefined]) { const b = start(); b.snap([OLD], p); b.fail(NEW, OLD); b.snap([NEW], null); assert.deepEqual([b.list, b.done], [[OLD], 0], "the cache proves nothing"); b.snap([NEW], p); assert.deepEqual([b.list, b.done], [[NEW], 1]); b.snap([NEW], p); assert.equal(b.done, 1); }
});

test("a snapshot from before the error proves nothing if the service never says what is pending; ACK_MS after the error it is what the db holds", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const p of [undefined, false]) { const o = start(); o.snap([NEW], p); assert.equal(o.fail(NEW, null), false); assert.deepEqual(o.list, []); t.mock.timers.tick(ACK_MS); assert.deepEqual([o.list, o.done], [[NEW], 1]); }
  const o = start(); o.snap([NEW], true); o.fail(NEW, null); t.mock.timers.tick(10 * ACK_MS); assert.deepEqual([o.list, o.done], [[], 0], "still pending: still not known"); o.snap([NEW], false); assert.deepEqual([o.list, o.done], [[NEW], 1]);
});

test("another tab's row shows, whatever failed here; a later write of the same row that is answered ends the matter", () => {
  const o = start(), other = row("a", 9); o.snap([OLD], false); o.fail(NEW, OLD); o.snap([other], true); assert.deepEqual(o.list, [other]);
  o.a.took("a", row("a", 10)); o.snap([row("a", 10)], false); o.snap([NEW], false); assert.deepEqual([o.list, o.done], [[NEW], 0]);
});

test("a write that fails after one that was answered but is not in a snapshot yet: the answered one shows, and a snapshot without either proves no removal", () => {
  const LAST = row("a", 3), o = start(); o.snap([OLD], false); o.a.took("a", NEW); assert.equal(o.fail(LAST, NEW), false); assert.deepEqual(o.list, [NEW]);
  o.snap([LAST], true); assert.deepEqual(o.list, [NEW]); o.snap([LAST], false); assert.deepEqual([o.list, o.done], [[LAST], 1]);
  const d = start(); d.snap([], false); d.a.took("a", NEW); d.fail(null, NEW); d.snap([], false); assert.deepEqual([d.list, d.done], [[NEW], 0]); d.snap([NEW], false); assert.deepEqual([d.list, d.done], [[NEW], 0]);
  d.snap([], false); assert.deepEqual([d.list, d.done], [[], 1], "then the removal is in");
});
