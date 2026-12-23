// The db side of the read marks (js/db.js) against the stub in tests/dbstub.js: where a mark lives, that it is written at once and never under review/, and that what the page could not
// read, or could not confirm, is never taken for "not viewed". The real service is not reached.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js"), { makeStub } = require("./dbstub.js");
const { openDb, planSubmit, mkVerdict, BATCHES, nodeMark, fileMark } = load(["openDb", "planSubmit", "mkVerdict", "BATCHES", "nodeMark", "fileMark"], ...["line", "verdict", "mark", "db"].map(f => `AntiqueSteps/js/${f}.js`));
const sleep = ms => new Promise(r => setTimeout(r, ms)), tick = () => sleep(5), wait = async (f, n = 200) => { for (let i = 0; i < n && !f(); i++) await sleep(10); };
const M = "data/users/u1/lists/marks/", opened = async (opts, ...args) => { const s = makeStub(opts); return { s, h: await openDb(s.claude, ...args) }; };
const file = (path, at = 1, node = "A1") => ({ node, path, old: "a", new: "b", at }), read = (node, at = 1) => ({ node, tips: { [node]: "t" }, at });
const seeded = (...rows) => Object.fromEntries(rows.map(r => [M + (r.path === undefined ? nodeMark(r.node) : fileMark(r.node, r.path)), r]));
const watch = h => { const w = { rows: null, skipped: 0, late: 0, errs: [] }; h.watchMarks((l, n) => { w.rows = l; w.skipped = n; }, e => w.errs.push(e.message), () => w.late++); return w; };

test("a mark is private, one doc each, written at once; taking it off deletes its doc; nothing goes to review/ or to the drafts", async () => {
  const { h, s } = await opened();
  await h.putMark(fileMark("A1", "src/foo.py"), file("src/foo.py")); await h.putMark(nodeMark("A1"), read("A1"));
  assert.deepEqual(s.docs(""), { [M + "f_A1_src_2f_foo.py"]: file("src/foo.py"), [M + "n_A1"]: read("A1") });
  await h.putMark(nodeMark("A1"), null);
  assert.deepEqual(Object.keys(s.docs("")), [M + "f_A1_src_2f_foo.py"]);
  assert.deepEqual(s.log.map(w => w.op), ["set", "set", "delete"]);
});

test("a path that is long, odd or not ASCII makes a path the service takes", async () => {
  const { h, s } = await opened(), paths = ["a b/ç.py", "deep/".repeat(90) + "x", "deep/".repeat(90) + "y", "..", "😁"];
  for (const p of paths) await h.putMark(fileMark("A1", p), file(p));
  assert.deepEqual(Object.values(s.docs(M)).map(d => d.path), paths);
});

test("with no user capability there is no private place, so there are no marks at all: nothing is read or written", async () => {
  const { h, s } = await opened({ uid: null });
  assert.equal(h.author, null); assert.throws(() => h.putMark(nodeMark("A1"), read("A1"))); assert.deepEqual([s.log, s.watching()], [[], 0]);
});

test("watchMarks gives every row, more than a page of results too, also those another tab adds and removes; a wrong shape is ignored and counted; only known fields are kept", async () => {
  const rows = Array.from({ length: 1500 }, (_, i) => file("f" + i)), { h, s } = await opened({ seed: { ...seeded(...rows), [M + "n_B1"]: { node: "B1", tips: "x", at: 1 }, [M + "zz"]: file("q"), [M + "n_A1"]: { ...read("A1"), draft: true } } }), w = watch(h);
  await tick(); assert.deepEqual([w.rows.length, w.skipped], [1501, 2]);
  assert.deepEqual(w.rows.find(r => r.id === "n_A1"), { ...read("A1"), id: "n_A1" });
  s.put(M + fileMark("A1", "new"), file("new")); await tick(); assert.equal(w.rows.length, 1502);
  s.remove(M + "n_A1"); await tick(); assert.equal(w.rows.length, 1501); assert.deepEqual([w.late, w.errs], [0, []]);
});

test("a read that hangs, or errors, is told: late(), or the error, never an empty list", async () => {
  const hung = watch((await opened({ hangRead: "marks$", seed: seeded(read("A1")) }, 60)).h);
  await sleep(150); assert.deepEqual([hung.rows, hung.late], [null, 1]);
  const refused = watch((await opened({ failRead: "marks$", seed: seeded(read("A1")) }, 60)).h);
  await sleep(150); assert.deepEqual([refused.rows, refused.late, refused.errs], [null, 0, ["stub: read refused"]]);
  const { h, s } = await opened({ seed: seeded(read("A1")) }, 60), w = watch(h); await tick(); s.endRead("marks$"); await sleep(150); assert.deepEqual([w.rows.length, w.late, w.errs], [1, 0, ["stub: the listener ended"]], "one that ends later says so once, and is not late");
});

test("a snapshot from the cache confirms nothing: it is not shown, at first or later; past the limit it is told, and the next confirmed one is shown", async () => {
  const first = watch((await opened({ cacheFirst: true, seed: seeded(read("A1")) }, 500)).h);
  await sleep(5); assert.equal(first.rows, null, "the empty first answer is the cache's"); await wait(() => first.rows); assert.deepEqual([first.rows.length, first.late], [1, 0]);
  // a collection too large to read whole arrives with fromCache: true, and holds only some of its rows
  const { h, s } = await opened({ seed: seeded(file("a"), file("b"), file("c")) }, 60), w = watch(h); await tick(); assert.equal(w.rows.length, 3);
  s.cacheOnly("marks$"); s.put(M + fileMark("A1", "d"), file("d")); await tick(); assert.deepEqual([w.rows.length, w.late], [3, 0], "a short while of it changes nothing");
  await sleep(150); assert.equal(w.late, 1, "it lasts: told once"); s.put(M + fileMark("A1", "e"), file("e")); await sleep(150); assert.equal(w.late, 1);
  s.cacheOnly(null); s.put(M + fileMark("A1", "f"), file("f")); await tick(); assert.equal(w.rows.length, 6);
});

test("a write the service was too busy for is made once more; a snapshot says whether it holds a write of this page's own that is still out", async () => {
  const { h, s } = await opened(), pend = []; h.watchMarks((l, n, p) => pend.push([l.length, p]), () => {}, () => {}); await tick();
  s.failWrite(1, "resource_exhausted"); await h.putMark("n_A1", read("A1")); await tick(); assert.deepEqual(Object.keys(s.docs("")), [M + "n_A1"]);
  assert.deepEqual([pend[0], pend[1], pend.at(-1)], [[0, false], [1, true], [1, false]]);
});

test("a write that fails, is too slow, or lands with its answer lost, is an error to the page", async () => {
  const { h, s } = await opened({}, 30);
  s.failWrite(1); await assert.rejects(h.putMark("n_A1", read("A1")), /refused/); assert.deepEqual(s.docs(""), {});
  s.failAfter(1); await assert.rejects(h.putMark("n_A1", read("A1")), /lost/); assert.equal(Object.keys(s.docs("")).length, 1);
  s.slow("marks/", 150); await assert.rejects(h.putMark("n_A1", null), /did not answer/);
});

test("with more batches than are listened to live, one of the older ones hanging, the page has fewer than the 64 subscriptions that are the limit", async () => {
  const seed = {}; for (let i = 1; i <= BATCHES + 5; i++) { const b = "b" + i; seed[`review/${b}/verdicts/A1`] = { ...mkVerdict({ node: "A1", verdict: "approve", blocking: false, tips: {}, at: i }), batch: b, sent: i }; seed["review/" + b] = { status: "submitted", at: i }; }
  const { h, s } = await opened({ seed }, 1000); let most = 0;
  h.watchDrafts(() => {}); watch(h); h.watchShared(() => {});
  for (let i = 0; i < 60; i++) { most = Math.max(most, s.watching()); await new Promise(r => setImmediate(r)); }
  assert.ok(most >= 2 * BATCHES + 3 && most <= 62, `${most} at once: the live batches' two each, the marker list, the drafts, the marks, and an older batch being read`);
  await h.submit(planSubmit([{ ...mkVerdict({ node: "A1", verdict: "changes", blocking: false, tips: {}, at: 99 }), id: "v-A1" }], "u1", "new", 999)); await sleep(50); assert.ok(s.watching() <= 62, "after another Submit: " + s.watching());
});
