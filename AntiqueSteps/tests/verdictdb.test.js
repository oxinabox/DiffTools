// The db side of verdicts (js/db.js) against the stub in tests/dbstub.js, in every one of its modes: where a verdict draft lives, what Submit writes and in which order,
// what a reader gets back, and that no read is ever taken for "no verdict". The real service is not reached.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js"), { makeStub } = require("./dbstub.js");
const { openDb, planSubmit, mkVerdict, BATCHES } = load(["openDb", "planSubmit", "mkVerdict", "BATCHES"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/db.js");
const tick = () => new Promise(r => setTimeout(r, 5)), wait = async (f, n = 200) => { for (let i = 0; i < n && !f(); i++) await new Promise(r => setTimeout(r, 10)); };
const P = "data/users/u1/drafts/";

const vdraft = (node, verdict = "changes", extra = {}) => ({ ...mkVerdict({ node, verdict, blocking: false, tips: { [node]: "tip-" + node }, author: "u1", at: 100, ...extra }), id: "v-" + node });
const cdraft = n => ({ id: "d" + n, node: "A1", commit: null, tip: "tip1", path: "a.py", side: "new", line: n, text: "line " + n, key: "k" + n, body: "comment " + n, author: "u1", at: 100 + n });
const opened = async (opts, ...args) => { const s = makeStub(opts); return { s, h: await openDb(s.claude, ...args) }; };
const row = (batch, node, extra = {}) => [`review/${batch}/verdicts/${node}`, { node, verdict: "changes", blocking: false, tips: { [node]: "t" }, author: "u1", at: 5, batch, sent: 7, ...extra }];
const marker = (batch, at) => [`review/${batch}`, { status: "submitted", count: 0, verdicts: 1, at }];
const many = n => { const seed = {}; for (let i = 1; i <= n; i++) { const [rp, r] = row("b" + i, "N" + i, { sent: i }); seed[rp] = r; const [mp, m] = marker("b" + i, i); seed[mp] = m; } return Object.fromEntries(Object.entries(seed)); };

test("a verdict draft is private: under data/users/<id>/drafts, never under review/ (also with no user capability: the shared drafts/ path, still not review/)", async () => {
  const { h, s } = await opened();
  await h.putDraft("v-A1", vdraft("A1"));
  assert.deepEqual(Object.keys(s.docs("")), [P + "v-A1"]);
  const anon = await opened({ uid: null });
  await anon.h.putDraft("v-A1", vdraft("A1"));
  assert.deepEqual(Object.keys(anon.s.docs("")), ["drafts/v-A1"]);
  assert.equal(Object.keys(s.docs("review")).length + Object.keys(anon.s.docs("review")).length, 0);
});

test("landed() takes a batch's marker only from a snapshot that is not the cache, and fails when none comes; submit() of a landed plan writes nothing", async () => {
  const [p, m] = marker("b1", 7), { h, s } = await opened({ seed: { [p]: m }, cacheFirst: true });
  assert.deepEqual([await h.landed("b1"), await h.landed("b2"), s.watching()], [true, false, 0], "the empty cached snapshot is not 'no marker', and no listener is left");
  await h.submit(planSubmit([vdraft("A1")], "u1", "b1", 7), true);
  assert.deepEqual(s.log, []);
  const silent = await opened({ hangRead: "^review$" }, 30);
  await assert.rejects(silent.h.landed("b1"), /did not answer/);
});

test("watchDrafts gives verdict drafts with their kind, mixed with comment drafts; one of the wrong shape is ignored and counted", async () => {
  const bad = { ...vdraft("A2"), verdict: "<b>x</b>" }, evil = { ...vdraft("A3"), blocking: true, verdict: "approve" };
  const { h } = await opened({ seed: { [P + "v-A1"]: vdraft("A1"), [P + "d1"]: cdraft(1), [P + "v-A2"]: bad, [P + "v-A3"]: evil } });
  let got = [], skipped = -1; h.watchDrafts((l, n) => { got = l; skipped = n; }); await tick();
  assert.deepEqual(got.map(d => d.id + ":" + (d.kind ?? "comment")).sort(), ["d1:comment", "v-A1:verdict"]);
  assert.equal(skipped, 2, "an approval that is blocking, and an unknown verdict, are not verdicts");
  assert.deepEqual(Object.keys(got.find(d => d.kind)).sort(), ["at", "author", "blocking", "id", "kind", "node", "tips", "verdict"], "only the known fields are kept");
});

test("planSubmit: verdict rows at review/<batch>/verdicts/<node> first, then the comment rows, the marker last; the marker counts both and names tips of comments only", () => {
  const plan = planSubmit([cdraft(1), vdraft("A1", "approve"), vdraft("B1", "changes", { blocking: true })], "u9", "b9", 555);
  assert.deepEqual(plan.rows.map(r => r.path), ["review/b9/verdicts/A1", "review/b9/verdicts/B1", "review/b9/comments/d1"]);
  assert.deepEqual(plan.rows[1].data, { node: "B1", verdict: "changes", blocking: true, tips: { B1: "tip-B1" }, author: "u9", at: 100, batch: "b9", sent: 555 });
  assert.equal("kind" in plan.rows[0].data || "id" in plan.rows[0].data || "status" in plan.rows[0].data, false, "no kind, id or status on a shared row");
  assert.deepEqual(plan.marker, { path: "review/b9", data: { status: "submitted", count: 1, verdicts: 2, author: "u9", at: 555, tips: { A1: "tip1" } } });
});

test("a Submit of verdicts alone works: the rows, then a marker with no comments", async () => {
  const { h, s } = await opened();
  await h.submit(planSubmit([vdraft("A1", "approve"), vdraft("B1")], "u1", "b1", 1));
  assert.deepEqual(s.log.map(w => w.path), ["review/b1/verdicts/A1", "review/b1/verdicts/B1", "review/b1"]);
  assert.deepEqual([s.log.at(-1).data.count, s.log.at(-1).data.verdicts], [0, 2]);
});

test("kill the write chain at each step: nothing is visible before the marker, and a retry of the same plan makes no second batch", async () => {
  const plan = planSubmit([vdraft("A1", "approve"), vdraft("B1"), cdraft(1)], "u1", "b1", 1), steps = plan.rows.length + 1;
  for (let k = 1; k <= steps; k++) {
    const { h, s } = await opened(); let seen = [], batches = 0;
    const w = h.watchShared((l, n, f, v) => { seen = v; }); await tick(); await tick();
    s.failWrite(k);
    await assert.rejects(h.submit(plan), /refused/, "step " + k);
    await tick(); await tick();
    assert.equal("review/b1" in s.docs("review"), false, `step ${k}: no marker`);
    assert.deepEqual(seen, [], `step ${k}: the agent-side reader, the page's own, shows no verdict of a batch with no marker`);
    await h.submit(plan); await wait(() => seen.length === 2);
    batches = Object.keys(s.docs("review")).filter(p => /^review\/[^/]+$/.test(p)).length;
    assert.equal(batches, 1, `step ${k}: one batch after the retry`);
    assert.equal(s.log.filter(x => x.path === "review/b1").length, 1, "the marker was written once");
    assert.deepEqual(seen.map(v => v.node).sort(), ["A1", "B1"], `step ${k}: both verdicts, once each`);
    assert.equal(Object.keys(s.docs("review")).length, 4);
    w.retry();
  }
});

test("failAfter: a row whose write landed but whose answer was an error is rewritten by the retry, the same doc, not a second one", async () => {
  const { h, s } = await opened(), plan = planSubmit([vdraft("A1", "approve")], "u1", "b1", 1);
  s.failAfter(1);
  await assert.rejects(h.submit(plan), /lost/);
  assert.equal("review/b1" in s.docs("review"), false);
  await h.submit(plan);
  assert.deepEqual(Object.keys(s.docs("review")).sort(), ["review/b1", "review/b1/verdicts/A1"]);
});

test("watchShared gives verdict rows (fourth argument): submitted batches only, every author's, the wrong shape ignored and counted", async () => {
  const seed = Object.fromEntries([row("b1", "A1"), row("b1", "B1", { author: "u2" }), row("b2", "A1", { verdict: "approve", sent: 9 }), row("b3", "A1"), row("b4", "A1"),
    row("b1", "bad1", { verdict: "x" }), row("b1", "bad2", { tips: "t" }), row("b1", "bad3", { sent: "1" }), row("b1", "bad4", { verdict: "approve", blocking: true })]);
  const { h } = await opened({ seed: { ...seed, ...Object.fromEntries([marker("b1", 1), marker("b2", 2), ["review/b4", { status: "withdrawn", at: 3 }]]) } });   // b3: rows, no marker; b4: a marker that is not submitted
  let v = [], c = [], skipped = -1; h.watchShared((l, n, f, vs) => { c = l; skipped = n; v = vs; });
  await wait(() => v.length >= 3); await tick();
  assert.deepEqual(v.map(r => r.batch + "/" + r.node).sort(), ["b1/A1", "b1/B1", "b2/A1"]);
  assert.deepEqual(c, []);
  assert.equal(skipped, 4);
  assert.deepEqual(Object.keys(v[0]).sort(), ["at", "author", "batch", "blocking", "id", "node", "sent", "tips", "verdict"], "only the known fields (and the doc id): a row cannot carry a flag the page reads as its own");
});

test("the newest BATCHES batches are listened to live (a comments and a verdicts collection each), older ones read once and let go, and every verdict comes", async () => {
  const n = BATCHES + 5, { h, s } = await opened({ seed: many(n) }); let v = [], errs = [];
  h.watchShared((l, k, f, vs) => { v = vs; }, e => errs.push(e.message));
  await wait(() => v.length === n, 400);
  assert.equal(v.length, n, "the oldest batches' verdicts are there too");
  assert.deepEqual(errs, []);
  assert.ok(s.watching() <= 2 * BATCHES + 1, "the marker list and two collections per live batch: " + s.watching());
  assert.ok(2 * BATCHES + 2 <= 64, "and the page, with its drafts listener, stays under the 64 subscriptions a page may hold");
  const [rp, r] = row("bnew", "Z", { sent: 99 }); s.put(rp, r); s.put("review/bnew", { status: "submitted", count: 0, verdicts: 1, at: 99 });
  await wait(() => v.length === n + 1); assert.equal(v.length, n + 1); assert.ok(s.watching() <= 2 * BATCHES + 1, "still: " + s.watching());
});

test("cacheFirst: an empty first answer from the cache is not an answer; every verdict, also of older batches, comes", async () => {
  const n = BATCHES + 3, { h } = await opened({ seed: many(n), cacheFirst: true }, 500); let v = [], failed = -1;
  h.watchShared((l, k, f, vs) => { v = vs; failed = f; });
  await wait(() => v.length === n, 600);
  assert.deepEqual([v.length, failed], [n, 0]);
});

test("hangRead on a verdicts collection: the others come, the hang is reported (never taken for no verdict), and retry() asks again", async () => {
  const n = BATCHES + 3, { h, s } = await opened({ seed: many(n), hangRead: "^review/b2/verdicts$" }, 80); let v = [], failed = -1, errs = [];
  const w = h.watchShared((l, k, f, vs) => { v = vs; failed = f; }, e => errs.push(e));
  await wait(() => v.length === n - 1 && failed === 1, 400);
  assert.deepEqual([v.length, failed], [n - 1, 1]); assert.ok(!v.some(r => r.batch === "b2"));
  s.hangRead(null); w.retry();
  await wait(() => v.length === n, 400); assert.deepEqual([v.length, failed], [n, 0]);
  const live = await opened({ seed: many(3), hangRead: "^review/b3/verdicts$" }, 80); let v2 = [], f2 = -1;   // a live one, not an older one
  live.h.watchShared((l, k, f, vs) => { v2 = vs; f2 = f; });
  await wait(() => f2 === 1, 400); assert.deepEqual([v2.length, f2], [2, 1]);
});

test("failRead on the verdicts collections gives the page's error callback a message, and the count of what could not be read", async () => {
  const { h } = await opened({ seed: many(3), failRead: "/verdicts$" }, 80); let failed = -1, errs = [];
  h.watchShared((l, k, f) => { failed = f; }, e => errs.push(e.message));
  await wait(() => failed === 3 && errs.length === 3, 400);
  assert.deepEqual([failed, errs.length], [3, 3]); assert.match(errs[0], /refused/);
});

test("readDelay and snapshotLag: a verdict row written later shows once its snapshot arrives, and a late first read is waited for", async () => {
  const { h, s } = await opened({ seed: many(3), readDelay: { pattern: "/verdicts$", ms: 120 }, snapshotLag: 60 }, 2000); let v = [];
  h.watchShared((l, k, f, vs) => { v = vs; });
  await tick(); assert.equal(v.length, 0, "the reads have not answered yet, and that is not told as a verdict");
  await wait(() => v.length === 3); assert.equal(v.length, 3);
  const [rp, r] = row("b9", "N9", { sent: 50 }); s.put(rp, r); s.put("review/b9", { status: "submitted", count: 0, verdicts: 1, at: 50 });
  await wait(() => v.length === 4); assert.equal(v.length, 4);
  s.remove(rp); await wait(() => v.length === 3); assert.equal(v.length, 3, "a removed row goes");
});

test("what a Submit wrote is there at once, one row each, until a snapshot holds it: never a gap with no verdict, and a retried Submit shows it once", async () => {
  for (const lag of [{ snapshotLag: 150 }, { readDelay: { pattern: "/verdicts$", ms: 150 } }]) {
    const { h, s } = await opened(lag, 2000); let v = [];
    h.watchShared((l, k, f, vs) => { v = vs; }); await tick();
    const plan = planSubmit([vdraft("A1", "approve")], "u1", "b1", 9), shown = () => v.map(r => [r.batch, r.node, r.verdict]), want = [["b1", "A1", "approve"]];
    s.failWrite(2); await assert.rejects(h.submit(plan), /refused/); assert.deepEqual(shown(), [], "no marker, so nothing is shown as submitted");
    await h.submit(plan); assert.deepEqual(shown(), want, "at once");
    await h.submit(plan); assert.deepEqual(shown(), want, "the same batch again");
    await new Promise(r => setTimeout(r, 400)); assert.deepEqual(shown(), want, "and once the snapshots are in");
    s.remove("review/b1/verdicts/A1"); await wait(() => !v.length); assert.deepEqual(shown(), [], "from then on the snapshot is what counts");
  }
});

test("a submitted batch no snapshot shows within the limit is counted as a read without an answer, its verdict still shown; retry() reads it", async () => {
  for (const lag of [{ snapshotLag: 5000 }, { readDelay: { pattern: "^review/", ms: 5000 } }]) {
    const { h, s } = await opened(lag, 60); let v = [], failed = 0;
    const w = h.watchShared((l, k, f, vs) => { v = vs; failed = f; }); await tick();
    await h.submit(planSubmit([vdraft("A1")], "u1", "b1", 9));
    assert.deepEqual([v.length, failed], [1, 0]);
    // no marker in sight: the batch's verdicts, once; marker seen but its reads slow: its two collections, the verdicts one not counted twice
    const n = lag.snapshotLag ? 1 : 2; await wait(() => failed >= n); await new Promise(r => setTimeout(r, 100));
    assert.deepEqual([v.length, failed], [1, n], "past the limit: counted, and still shown");
    s.hangRead(null); w.retry(); await new Promise(r => setTimeout(r, 100));
    assert.equal(v.length, 1, "shown once after a retry too");
    if (lag.snapshotLag) assert.equal(failed, 0, "the retry read it");
  }
});

test("the sixth argument says whether the newest submitted verdict is known: wait until the list and the live batches' verdicts are read, failed past the limit, ok after retry()", async () => {
  for (const pattern of ["^review$", "/verdicts$"]) {
    const { h, s } = await opened({ seed: many(2), hangRead: pattern }, 60); const seen = [];
    const w = h.watchShared((l, k, f, vs, loading, newest) => { if (newest !== seen.at(-1)) seen.push(newest); }); await tick();
    await wait(() => seen.at(-1) === "failed"); assert.deepEqual(seen.filter(x => x !== "wait"), ["failed"], pattern + ": never taken for read");
    s.hangRead(null); w.retry(); await wait(() => seen.at(-1) === "ok"); assert.equal(seen.at(-1), "ok", pattern);
  }
  const { h } = await opened({ seed: many(2), hangRead: "/comments$" }, 60); let newest;
  h.watchShared((l, k, f, vs, loading, n) => { newest = n; }); await wait(() => newest === "ok");
  assert.equal(newest, "ok", "comments say nothing of a verdict's order");
});

test("a user capability that errors (throws, hangs, gives no id) opens no handle: verdict drafts are never written to the shared path", async () => {
  await assert.rejects(openDb(makeStub({ userError: "throw" }).claude), /user capability failed/);
  await assert.rejects(openDb(makeStub({ userError: "hang" }).claude, 30), /did not answer/);
  await assert.rejects(openDb(makeStub({ userId: "empty" }).claude), /no user id/);
});

test("a verdict draft write that is slow or refused fails visibly; put, update-less set and delete leave exactly the expected docs", async () => {
  const { h, s } = await opened({}, 30);
  s.failWrite(1); await assert.rejects(h.putDraft("v-A1", vdraft("A1")), /refused/);
  await h.putDraft("v-A1", vdraft("A1")); await h.putDraft("v-A1", vdraft("A1", "approve"));   // the same id again replaces: one draft per node
  assert.deepEqual(Object.keys(s.docs(P)), [P + "v-A1"]); assert.equal(s.docs(P)[P + "v-A1"].verdict, "approve");
  await h.dropDraft("v-A1"); assert.deepEqual(Object.keys(s.docs(P)), []);
  s.slow("v-A1", 150); await assert.rejects(h.putDraft("v-A1", vdraft("A1")), /did not answer/);
});
