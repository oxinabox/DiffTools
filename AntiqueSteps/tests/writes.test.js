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

test("a write without an answer is held until it is answered, or a confirmed snapshot has it; each write of a row has its own outcome", async () => {
  const o = start(), out = () => { const c = {}; c.p = new Promise((y, n) => { c.yes = y; c.no = n; }); return c; }, state = async p => Promise.race([p.then(() => "in", () => "refused"), new Promise(r => setImmediate(() => r("open")))]);
  const w1 = out(), w2 = out(), w3 = out(); o.snap([OLD], false); const d1 = o.a.hold(w1.p, "a", NEW), d2 = o.a.hold(w2.p, "a", row("a", 3)), d3 = o.a.hold(w3.p, "a", null);
  o.snap([NEW], true); o.snap([NEW], null); assert.deepEqual([await state(d1), o.a.waits()], ["open", true], "pending, or from the cache: no outcome");
  o.snap([row("a", 3)], false); assert.deepEqual([await state(d1), await state(d2), o.a.waits()], ["open", "in", true]);
  w1.no(new Error("no")); w3.yes(); assert.deepEqual([await state(d1), await state(d3), o.a.waits(), o.list], ["refused", "in", false, []]);
});

test("a held write a snapshot has: it shows over an older acknowledged write; with a later one acknowledged it is told so, and a draft that is not written again stays held", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] }); const never = new Promise(() => {}), LAST = row("a", 3);
  const o = start(); o.a.took("a", OLD); o.a.hold(never, "a", NEW); o.snap([NEW], false); assert.deepEqual([o.list, o.a.waits()], [[NEW], false]);
  let told; const l = start(); l.a.hold(never, "a", NEW, true).then(x => { told = x; }); assert.equal(l.a.waits(), true); l.a.took("a", LAST); assert.equal(l.a.waits(), true, "the older one may still land last");
  l.snap([NEW], true); t.mock.timers.tick(ACK_MS); assert.deepEqual([l.list, told], [[LAST], undefined], "pending: the last one shows, however long it takes"); l.a.took("a", LAST);
  l.snap([NEW], false); await null; assert.deepEqual([l.list, told], [[LAST], true]);
  let x; const other = row("a", 9), p = Promise.resolve(), r = start(); r.a.hold(p, "a", NEW, true).then(y => { x = y; }); r.a.took("a", LAST); r.snap([other], false); t.mock.timers.tick(ACK_MS); await p; await null; await null;
  assert.deepEqual([r.list, x, r.a.waits()], [[other], false, false], "answered, but another tab's row is there since: not to be written over");
  const c = start(); c.a.hold(never, "a", NEW); c.a.took("a", LAST); c.snap([NEW], false); t.mock.timers.tick(ACK_MS); assert.deepEqual([c.list, c.a.waits()], [[NEW], true]);
});

// clicks() with a list of its own: `log` has the clicks made again. A write is what it does to the list, then how it ends (a code: an error).
const { clicks } = load(["clicks"], "AntiqueSteps/js/db.js", "AntiqueSteps/js/writes.js"), tick = () => new Promise(r => setImmediate(r));
const line = () => {
  globalThis.S = { err: "" }; globalThis.set = o => Object.assign(globalThis.S, o);
  const own = acks((x, y) => x.at === y.at, () => {}), log = [], c = clicks(own, (id, e) => log.push(e?.name)), end = (code, does) => async () => { does?.(); if (code) throw Object.assign(new Error(code), { code }); };
  own.snap([], true); own.snap([], false);
  return { own, log, snap: async (...l) => { own.snap(l, false); await tick(); }, ask: (name, r, code, does, tried) => c.ask("a", { name }, "save it", "a", r, async unsure => { if (tried) unsure(); await end(code, does)(); own.took("a", r); }),
    // a write that db.js made twice: the first attempt ended in `unavailable`, the second was answered (does: what happens in between)
    twice: (name, r, does) => c.ask("a", { name }, "save it", "a", r, async unsure => { unsure(); await does?.(); own.took("a", r); }), dropTwice: () => c.drop("a", { name: "Submit's delete" }, "a", async unsure => unsure()),
    drop: code => c.drop("a", { name: "Submit's delete" }, "a", end(code)).catch(() => {}) };
};
const [R1, R2, R3] = [1, 2, 3].map(at => row("a", at));

test("a click that ended in an error and lands after a later one: the later one is made again, once, however it is known to be in", async () => {
  for (const [how, second] of [["answered", o => o.ask("second", R2)], ["an error, but it was in already", o => o.ask("second", R2, "timeout", () => o.own.snap([R2], false))], ["an error, and it landed later", async o => { await o.ask("second", R2, "timeout"); await o.snap(R2); }]]) {
    const o = line(); await o.ask("first", R1, "timeout"); await second(o); await o.snap(R2); assert.deepEqual(o.log, [], how);
    await o.snap(R1); assert.deepEqual(o.log, ["second"], how); await o.snap(R2); await o.snap(R1); assert.deepEqual(o.log, ["second"], how + ": once"); assert.equal(o.own.waits(), false);
  }
});

test("...but not after a refusal, not over another tab's row, and nothing is made again when the row is gone as the last one asked", async () => {
  const a = line(); await a.ask("first", R1, "invalid_argument"); await a.ask("second", R2); await a.snap(R2); await a.snap(R1); assert.deepEqual(a.log, [], "refused is final");
  const b = line(); await b.ask("first", R1, "timeout"); await b.ask("second", R2); await b.snap(R2); await b.snap(R3); assert.deepEqual(b.log, [], "another tab's row");
  const c = line(); await c.ask("first", R1); await c.snap(R1); await c.drop("timeout"); await c.ask("second", R2); await c.snap(R2); await c.drop(); await c.snap(); assert.deepEqual(c.log, [], "deleted twice");
});

test("a click written twice, whose first attempt lands after a later click: the later one is made again. The second attempt's own row, seen at once or late, is not that landing", async () => {
  const a = line(); await a.twice("first", R1); await a.snap(R1); await a.snap(R1); assert.equal(a.own.waits(), false, "nothing waits for it");
  await a.ask("second", R2); await a.snap(R1); assert.deepEqual(a.log, [], "a snapshot from before the second click"); await a.snap(R2); assert.deepEqual(a.log, []);
  await a.snap(R1); assert.deepEqual(a.log, ["second"]); await a.snap(R2); await a.snap(R1); assert.deepEqual(a.log, ["second"], "once");
  const b = line(); await b.twice("first", R1, () => b.snap(R1)); await b.ask("second", R2); await b.snap(R2); await b.snap(R1); assert.deepEqual(b.log, ["second"], "the second attempt's snapshot came before its answer: the first is still out");
  const c = line(); await c.twice("first", R1); await c.snap(R1); await c.drop(); await c.snap(); await c.snap(R1); assert.deepEqual(c.log, ["Submit's delete"], "it lands after Submit's delete");
  const d = line(); await d.ask("sent", R1); await d.snap(R1); await d.dropTwice(); await d.snap(); await d.ask("next", R2); await d.snap(R2); await d.snap(); assert.deepEqual(d.log, ["next"], "Submit's delete was the one written twice");
});

test("a click that ended in an error lands while the answer to the later one is still believed (its snapshot came first): that one is made again at once", async () => {
  const o = line(); await o.ask("first", R1, "timeout"); await o.ask("second", R2, "", () => o.own.snap([R2], false)); await o.snap(R1); assert.deepEqual(o.log, ["second"]);
});

test("both attempts of a click ended in an error, and land one by one, each after a later click: that click is made again each time", async () => {
  const o = line(); await o.ask("first", R1, "unavailable", null, true); await o.snap(R1); await o.ask("second", R2); await o.snap(R2); await o.snap(R1); assert.deepEqual(o.log, ["second"]);
});

test("a delete in doubt, then the next click, then another tab's row: that row's removal is not taken for the late delete. A row of this tab, or the one the delete was to remove, changes nothing", async () => {
  const doubt = { error: o => o.drop("timeout"), "first of two attempts": o => o.dropTwice(), "no answer": async o => { o.own.hold(new Promise(() => {}), "a", null, true).then(late => late && o.log.push("next")); } };
  for (const how in doubt) {
    const upto = async () => { const o = line(); await o.snap(R1); await doubt[how](o); await o.ask("next", R2); return o; };
    const a = await upto(); await a.snap(R2); await a.snap(R3); assert.deepEqual(a.own.snap([], true), [], how + ": not shown again either"); await a.snap(); assert.deepEqual([a.log, a.own.now("a"), a.own.waits()], [[], null, false], how);
    const f = await upto(), R4 = row("a", 4); await f.snap(R2); await f.snap(R3); await f.drop("timeout"); await f.ask("last", R4); await f.snap(R4); await f.snap(); assert.deepEqual(f.log, ["last"], how + ": a second delete in doubt, made after the other tab's row, still counts");
    const b = await upto(); await b.snap(R3); await b.snap(); assert.deepEqual(b.log, [], how + ": the other tab's row came while the answer to the click was still believed");
    const c = await upto(); await c.snap(R1); await c.snap(R2); await c.snap(); assert.deepEqual(c.log, ["next"], how + ": the row to remove was still there");
    const d = line(); await d.snap(R1); await doubt[how](d); await d.ask("next", R2, "", () => d.own.snap([R2], false)); await d.snap(R2); await d.snap(); assert.deepEqual(d.log, ["next"], how + ": this tab's row was in a snapshot before its write was answered");
    const e = await upto(); e.own.snap([R3], true); e.own.snap([R3], null); await e.snap(R2); await e.snap(); assert.deepEqual(e.log, ["next"], how + ": only a confirmed snapshot counts");
  }
});

test("Submit's own delete that lands after the next click: that click is made again; an older click that lands after Submit's delete: the delete is", async () => {
  const a = line(); await a.ask("sent", R1); await a.snap(R1); await a.drop("timeout"); assert.deepEqual([globalThis.S.err, a.own.waits()], ["", false], "nothing is said, nothing waits");
  await a.ask("next", R2); await a.snap(R2); await a.snap(); assert.deepEqual(a.log, ["next"]);
  const b = line(); await b.ask("first", R1, "timeout"); await b.ask("sent", R2); await b.snap(R2); await b.drop(); await b.snap(); await b.snap(R1); assert.deepEqual(b.log, ["Submit's delete"]);
});
