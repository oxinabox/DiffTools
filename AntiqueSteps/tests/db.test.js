const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js"), { makeStub } = require("./dbstub.js");
const { openDb, planSubmit, BATCHES } = load(["openDb", "planSubmit", "BATCHES"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/db.js");
const tick = () => new Promise(r => setTimeout(r, 5));

const draft = (n, extra = {}) => ({ id: "d" + n, node: "A1", commit: null, tip: "tip1", path: "a.py", side: "new", line: n, text: "line " + n, key: "k" + n, body: "comment " + n, author: "u1", at: 100 + n, ...extra });
const opened = async (opts, ...args) => { const s = makeStub(opts); return { s, h: await openDb(s.claude, ...args) }; };

test("openDb: null without the db capability (not declared, or signed out); a hung db gives up", async () => {
  assert.equal(await openDb(makeStub({ noDb: true }).claude), null);
  assert.equal(await openDb(undefined), null);
  assert.equal(await openDb({}), null);
  assert.equal(await openDb(makeStub({ hang: true }).claude, 20), null);
});

test("openDb: the user's id is the author, and drafts live under data/users/<id>", async () => {
  const { h, s } = await opened({ uid: "u_42" });
  assert.equal(h.author, "u_42");
  await h.putDraft("d1", draft(1));
  assert.deepEqual(Object.keys(s.docs("")), ["data/users/u_42/lists/drafts/d1"]);
});

test("openDb: a user id that cannot be part of a path is an error at once, which the page shows, not a list that never loads", async () => {
  for (const uid of ["a/b", "a b", ".."]) await assert.rejects(openDb(makeStub({ uid }).claude), TypeError, uid);
});

test("drafts: save, edit and delete leave exactly the expected docs", async () => {
  const { h, s } = await opened();
  const P = "data/users/u1/lists/drafts/";
  await h.putDraft("d1", draft(1)); await h.putDraft("d2", draft(2));
  assert.deepEqual(Object.keys(s.docs(P)), [P + "d1", P + "d2"]);
  await h.editDraft("d1", { body: "new words", at: 200 });
  assert.equal(s.docs(P)[P + "d1"].body, "new words");
  assert.equal(s.docs(P)[P + "d1"].path, "a.py");   // an edit changes the text only
  await h.dropDraft("d2");
  assert.deepEqual(Object.keys(s.docs(P)), [P + "d1"]);
  assert.deepEqual(s.log.map(w => w.op), ["set", "set", "update", "delete"]);
});

test("watchDrafts hears every change, with the doc id", async () => {
  const { h } = await opened(), seen = [];
  h.watchDrafts(list => seen.push(list.map(d => d.id + ":" + d.body)));
  await tick(); await h.putDraft("d1", draft(1)); await tick(); await h.editDraft("d1", { body: "x", at: 200 }); await tick(); await h.dropDraft("d1"); await tick();
  // (each write is heard twice, when it is made and when it has landed)
  assert.deepEqual(seen.filter((l, i) => String(l) !== String(seen[i - 1])), [[], ["d1:comment 1"], ["d1:x"], []]);
});

test("planSubmit: one shared row per draft under review/<batch>/comments, then a marker doc review/<batch> saying submitted", () => {
  const plan = planSubmit([draft(1), draft(2, { commit: "c0ffee", tip: "c0ffee" })], "u1", "b9", 555);
  assert.deepEqual(plan.rows.map(r => r.path), ["review/b9/comments/d1-101", "review/b9/comments/d2-102"]);
  assert.equal(plan.marker.path, "review/b9");
  assert.deepEqual(plan.marker.data, { status: "submitted", count: 2, verdicts: 0, author: "u1", at: 555, tips: { A1: "tip1" } });   // a commit's comment says nothing of the node's tip
  assert.equal(plan.rows[0].data.batch, "b9");
  assert.equal(plan.rows[0].data.body, "comment 1");
  assert.equal("status" in plan.rows[0].data, false, "a row has no status of its own: a half-written batch must not look submitted");
});

test("submit writes all the shared rows first and the marker last", async () => {
  const { h, s } = await opened();
  await h.submit(planSubmit([draft(1), draft(2), draft(3)], "u1", "b1", 1));
  assert.deepEqual(s.log.map(w => w.path), ["review/b1/comments/d1-101", "review/b1/comments/d2-102", "review/b1/comments/d3-103", "review/b1"]);
  assert.equal(s.log.at(-1).data.status, "submitted");
});

test("a failure on the 2nd write leaves no marker; the same batch retried writes the rest, with no duplicate rows", async () => {
  const { h, s } = await opened(), plan = planSubmit([draft(1), draft(2), draft(3)], "u1", "b1", 1);
  s.failWrite(2);
  await assert.rejects(h.submit(plan), /refused/);
  assert.equal("review/b1" in s.docs("review"), false, "no marker, so nothing is submitted");
  await h.submit(plan);
  assert.deepEqual(Object.keys(s.docs("review")).sort(), ["review/b1", "review/b1/comments/d1-101", "review/b1/comments/d2-102", "review/b1/comments/d3-103"]);
  assert.equal(s.log.filter(w => w.path === "review/b1").length, 1);
});

test("watchShared: only batches with a submitted marker; rows with no marker are ignored; every author's comments come", async () => {
  const row = (batch, id, author) => [`review/${batch}/comments/${id}`, { ...draft(1), batch, author }];
  const { h } = await opened({ seed: { ...Object.fromEntries([row("b1", "c1", "u1"), row("b1", "c2", "u2"), row("b2", "c3", "u2"), row("b3", "c4", "u1"), row("b4", "c5", "u1")]),
    "review/b1": { status: "submitted", count: 2 }, "review/b2": { status: "submitted", count: 1 }, "review/b4": { status: "withdrawn", count: 1 } } });   // b3 has rows and no marker: half written; b4's marker says something else
  let got = [];
  h.watchShared(list => { got = list; });
  await tick(); await tick();
  assert.deepEqual(got.map(c => c.id).sort(), ["c1", "c2", "c3"]);
  assert.deepEqual(new Set(got.map(c => c.author)), new Set(["u1", "u2"]));
});

test("openDb: a user capability that errors or hangs is an error, which the page shows", async () => {
  await assert.rejects(openDb(makeStub({ userError: "throw" }).claude), /user capability failed/);
  await assert.rejects(openDb(makeStub({ userError: "hang" }).claude, 30), /user capability did not answer/);
  await assert.rejects(openDb(makeStub({ userId: "reject" }).claude), /no id/);
  await assert.rejects(openDb(makeStub({ userId: "hang" }).claude, 30), /user id did not answer/);
});

test("openDb: no user capability, or no usable id (null, empty, undefined): a handle that can do nothing, so nothing is ever written to a shared path", async () => {
  for (const opts of [{ uid: null }, { userId: "null" }, { userId: "empty" }, { userId: "undef" }]) assert.deepEqual(await openDb(makeStub(opts).claude), { author: null }, JSON.stringify(opts));
});

test("openDb: canWrite is false only when user.can says so; true, null (it cannot say), an error and a user capability without can() leave it on", async () => {
  for (const [canWrite, want] of [[false, false], [true, true], [null, true]]) assert.equal((await opened({ canWrite })).h.canWrite, want, String(canWrite));
  const s = makeStub(), use = user => openDb({ use: async n => n === "user" ? user : s.claude.use(n) });
  assert.equal((await use({ id: async () => "u1" })).canWrite, true);
  assert.equal((await use({ id: async () => "u1", can: async () => { throw new Error("no"); } })).canWrite, true);
});

test("rows of the wrong shape are not shown, and the page is told how many (nothing in a row reaches the page as markup)", async () => {
  const good = { ...draft(1), batch: "b1", author: "u2" }; delete good.id;
  const hostile = [{ side: "<img src=x onerror=1>" }, { line: "<img src=x onerror=1>" }, { line: 1.5 }, { path: 5 }, { body: null }, { commit: 7 }, { author: {} }, { at: "now" }];
  const seed = { "review/b1": { status: "submitted", count: 9 }, "review/b1/comments/ok": good, ...Object.fromEntries(hostile.map((h, i) => ["review/b1/comments/bad" + i, { ...good, ...h }])) };
  const { h } = await opened({ seed }); let got = [], skipped = 0, errs = [];
  h.watchShared((l, n) => { got = l; skipped = n; }, e => errs.push(e.message));
  await tick(); await tick();
  assert.deepEqual(got.map(c => c.id), ["ok"]);
  assert.equal(skipped, 8, "the count of ignored rows comes with every snapshot");
  assert.deepEqual(errs, []);
  const bad = { ...draft(1), side: "<b>" }; const s2 = makeStub({ seed: { "data/users/u1/lists/drafts/x": bad, "data/users/u1/lists/drafts/y": draft(2) } }); const h2 = await openDb(s2.claude); let drafts = [];
  let skippedDrafts = 0; h2.watchDrafts((l, n) => { drafts = l; skippedDrafts = n; }); await tick();
  assert.deepEqual(drafts.map(d => d.id), ["y"]); assert.equal(skippedDrafts, 1);
});

test("a marker write that is slow is waited for, never given up on (a late marker would make a second batch of the same comment); a slow row is a failure", async () => {
  const { h, s } = await opened({}, 30), plan = planSubmit([draft(1)], "u1", "b1", 1);
  s.slow("^review/b1$", 150);
  await h.submit(plan);   // resolves, 150 ms later, though the limit is 30
  assert.ok("review/b1" in s.docs("review"));
  const second = await opened({}, 30); second.s.slow("^review/b2/comments/", 150);
  await assert.rejects(second.h.submit(planSubmit([draft(1)], "u1", "b2", 1)), /did not answer/);
});

test("watchShared shows every submitted batch, BATCHES + 15 of them: the newest BATCHES are listened to live (two collections each), older ones are read once and let go", async () => {
  const N = BATCHES + 15, seed = {};
  for (let i = 1; i <= N; i++) { seed["review/b" + i] = { status: "submitted", count: 1, at: i }; seed[`review/b${i}/comments/c${i}`] = { ...draft(1), batch: "b" + i, author: "u1" }; }
  const { h, s } = await opened({ seed }); let got = [], errs = [];
  h.watchShared(l => { got = l; }, e => errs.push(e.message));
  for (let i = 0; i < 80; i++) await tick();
  assert.equal(got.length, N, "no batch is missing, the oldest included");
  assert.deepEqual(errs, []);
  assert.ok(s.watching() <= 2 * BATCHES + 1, "at most the marker list and the newest batches' comments and verdicts stay subscribed: " + s.watching());
  s.put(`review/b${N + 1}/comments/c${N + 1}`, { ...draft(1), batch: "b" + (N + 1), author: "u1" }); s.put("review/b" + (N + 1), { status: "submitted", count: 1, at: N + 1 });   // a new submit
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(got.length, N + 1); assert.ok(s.watching() <= 2 * BATCHES + 1, "still: " + s.watching());
});

const many = n => { const seed = {}; for (let i = 1; i <= n; i++) { seed["review/b" + i] = { status: "submitted", count: 1, at: i }; seed[`review/b${i}/comments/c${i}`] = { ...draft(1), batch: "b" + i, author: "u1" }; } return seed; };

test("an older batch's first answer from the cache (empty) is not taken as final: all 45 batches come", async () => {
  const { h } = await opened({ seed: many(45), cacheFirst: true }, 500); let got = [], failed = -1;
  h.watchShared((l, n, f) => { got = l; failed = f; });
  for (let i = 0; i < 200 && got.length < 45; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(got.length, 45, "batches 1-15, which are read once, are there although each first answered empty from the cache");
  assert.equal(failed, 0);
});

test("an older batch whose read never answers is reported, the others still come, and retry() asks for it again", async () => {
  const { h, s } = await opened({ seed: many(45), hangRead: "^review/b5/comments$" }, 80); let got = [], failed = -1, errs = [];
  const w = h.watchShared((l, n, f) => { got = l; failed = f; }, e => errs.push(e));
  for (let i = 0; i < 100 && (got.length < 44 || failed < 1); i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(got.length, 44, "every batch but the one that hung (older ones after it too)");
  assert.ok(!got.some(c => c.batch === "b5"));
  assert.equal(failed, 1, "and the page is told one batch could not be loaded"); assert.deepEqual(errs, []);
  s.hangRead(null); w.retry();
  for (let i = 0; i < 100 && got.length < 45; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(got.length, 45); assert.equal(failed, 0, "after a retry that worked, nothing is reported");
  s.hangRead("^review/b5/comments$"); w.retry(); // nothing failed now: retry asks for nothing
  await tick(); assert.equal(failed, 0);
});

test("a live batch pushed out of the newest BATCHES before its rows have arrived is read once, not lost", async () => {
  const { h, s } = await opened({ seed: many(40), readDelay: { pattern: "^review/b\\d+/comments$", ms: 150 } }, 2000); let got = [], failed = -1;
  h.watchShared((l, n, f) => { got = l; failed = f; });
  await new Promise(r => setTimeout(r, 30));   // the markers are in, no batch's rows yet
  s.put("review/b41/comments/c41", { ...draft(1), batch: "b41", author: "u1" }); s.put("review/b41", { status: "submitted", count: 1, at: 41 });   // the oldest of the live ones is pushed out of the newest BATCHES
  for (let i = 0; i < 100 && got.length < 41; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal(got.length, 41, "that one included"); assert.ok(got.some(c => c.batch === "b" + (41 - BATCHES))); assert.equal(failed, 0);
});

test("reads that never answer are reported, never taken for empty: a live batch, the marker list; retry() asks again", async () => {
  const { h, s } = await opened({ seed: many(45), hangRead: "^review/b45/comments$" }, 80); let got = [], failed = -1;
  const w = h.watchShared((l, n, f) => { got = l; failed = f; });
  for (let i = 0; i < 100 && (got.length < 44 || failed < 1); i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([got.length, failed], [44, 1], "the newest batch's read hung: 44 shown, one reported");
  s.hangRead(null); w.retry();
  for (let i = 0; i < 100 && got.length < 45; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([got.length, failed], [45, 0]);
  const m = await opened({ seed: many(3), hangRead: "^review$" }, 80); let got2 = [], failed2 = -1;
  const w2 = m.h.watchShared((l, n, f) => { got2 = l; failed2 = f; });
  for (let i = 0; i < 100 && failed2 < 1; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([got2.length, failed2], [0, 1], "no marker list: nothing shown, and it says so");
  m.s.hangRead(null); w2.retry();
  for (let i = 0; i < 100 && got2.length < 3; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([got2.length, failed2], [3, 0]);
});

test("watchDrafts says whether a snapshot not from the cache has answered, and calls late() when none does in time", async () => {
  const a = await opened({ seed: { "data/users/u1/lists/drafts/x": draft(1) }, cacheFirst: true }, 500); const calls = [];
  a.h.watchDrafts((l, n, ok) => calls.push([l.length, ok]), null, () => calls.push("late"));
  for (let i = 0; i < 50 && calls.length < 2; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(calls, [[0, false], [1, true]], "the cache's empty first answer is not an answer");
  const b = await opened({ hangRead: "drafts$" }, 60); let late = 0;
  b.h.watchDrafts(() => {}, null, () => late++); await new Promise(r => setTimeout(r, 150));
  assert.equal(late, 1);
});

test("only the known fields of a row are kept: a flag a row carries cannot make it look like a draft or give it a status", async () => {
  const row = { ...draft(1), batch: "b1", author: "u2", draft: true, status: "submitted", extra: "x" }; delete row.id;
  const { h } = await opened({ seed: { "review/b1": { status: "submitted", count: 1, at: 1 }, "review/b1/comments/r": row } }); let got = [];
  h.watchShared(l => { got = l; }); await tick(); await tick();
  assert.deepEqual(Object.keys(got[0]).sort(), ["at", "author", "batch", "body", "commit", "id", "key", "line", "node", "path", "side", "text", "tip"]);
});

test("a marker-list error, then a Retry that worked, is not followed by a late 'could not be loaded' from the first attempt's timer", async () => {
  const { h, s } = await opened({ seed: many(3), failRead: "^review$" }, 120); let got = [], failed = -1;
  const w = h.watchShared((l, n, f) => { got = l; failed = f; }, () => {});
  await tick(); await tick(); assert.equal(failed, 1, "the error is reported");
  s.failRead(null); w.retry();
  for (let i = 0; i < 50 && got.length < 3; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([got.length, failed], [3, 0]);
  await new Promise(r => setTimeout(r, 300));   // past the first attempt's 120 ms timer
  assert.equal(failed, 0, "nothing is reported late");
});

// ---- the documented database: this page's own writes show at once, before they are answered
const seen_ = h => { const out = { list: [], ids: () => out.list.map(c => c.id).sort() }; out.w = h.watchShared((l, n, f) => { out.list = l; out.failed = f; out.log.push(l.length); }); out.log = []; return out; };
const wait = ms => new Promise(r => setTimeout(r, ms)), MARKER = "^review/[^/]+$";
const modes = [["", {}], [", snapshots without hasPendingWrites", { noPending: true }], [", answers before snapshots", { snapshotLag: 60 }]];

for (const [name, opts] of modes) test("a Submit is not shown as submitted while its marker write is out, and is as soon as it is answered" + name, async () => {
  const { h, s } = await opened(opts), got = seen_(h); await tick(); s.slow(MARKER, 120);
  const done = h.submit(planSubmit([draft(1)], "u1", "b1", 1)); await wait(60);
  assert.deepEqual(got.ids(), [], "the marker is in our own snapshot, and not confirmed");
  assert.equal(await done, true, "answered"); await wait(20); assert.deepEqual(got.ids(), ["d1-101"]);
});

// the refused write leaves our snapshots with the refusal, or some ms after it; the snapshots say hasPendingWrites, or never do
for (const refusalLag of [0, 1, 50, 500]) for (const noPending of [false, true]) test(`a refused marker is an error, and its batch is never shown as submitted: out of the snapshots ${refusalLag} ms after the refusal${noPending ? ", no hasPendingWrites" : ""}`, async () => {
  const { h, s } = await opened({ refusalLag, noPending }), got = seen_(h); await tick(); s.slow(MARKER, 40); s.failWrite(1, "invalid_argument", MARKER);
  await assert.rejects(h.submit(planSubmit([draft(1)], "u1", "b1", 1)), /refused/); await wait(150);
  assert.ok(got.log.every(n => n === 0), "not for a moment"); assert.equal(got.failed, 0);
  assert.equal(await h.submit(planSubmit([draft(1)], "u1", "b1", 1)), true); await wait(20); assert.deepEqual(got.ids(), ["d1-101"], "and Submit again sends it");
});

test("a marker that landed although its answer was an error counts as submitted, but not as answered, once a list says it is there and nothing is pending", async () => {
  for (const opts of [{}, { snapshotLag: 60 }]) {
    const { h, s } = await opened(opts), got = seen_(h); await tick(); s.failAfter(1, "timeout", MARKER);
    assert.equal(await h.submit(planSubmit([draft(1)], "u1", "b1", 1)), false); await wait(100); assert.deepEqual(got.ids(), ["d1-101"]);
  }
});

test("a list without hasPendingWrites is no proof that a marker landed: the error stays, and Submit again is the same batch, answered", async () => {
  const { h, s } = await opened({ noPending: true }, 80), got = seen_(h), plan = planSubmit([draft(1)], "u1", "b1", 1); await tick(); s.failAfter(1, "timeout", MARKER);
  await assert.rejects(h.submit(plan), /answer was lost/); assert.deepEqual(got.ids(), []);
  assert.equal(await h.submit(plan), true); await wait(20); assert.deepEqual(got.ids(), ["d1-101"]); assert.equal(Object.keys(s.docs("review")).length, 2, "one batch");
});

test("a service whose snapshots always say that nothing is pending can make a refused marker look landed for a moment: it is never called answered, so its drafts are kept", async () => {
  const { h, s } = await opened({ noPending: "false", refusalLag: 50 }); seen_(h); await tick(); s.failWrite(1, "invalid_argument", MARKER);
  assert.equal(await h.submit(planSubmit([draft(1)], "u1", "b1", 1)), false);
});

test("a marker whose answer never comes is waited for, and not shown as submitted, whatever the snapshots say", async () => {
  for (const noPending of [false, true, "false"]) {
    const { h, s } = await opened({ noPending }, 30), got = seen_(h); await tick(); s.slow(MARKER, 20); s.failAfter(1, "never", MARKER); let over = false;
    h.submit(planSubmit([draft(1)], "u1", "b1", 1)).then(() => { over = true; }, () => { over = true; }); await wait(150);
    assert.deepEqual([over, got.ids()], [false, []], String(noPending));
  }
});

test("a marker whose answer was an error and whose reading back gets no answer stays an error; when a snapshot shows it later, it is submitted", async () => {
  const { h, s } = await opened({}, 60), got = seen_(h); await tick(); s.failAfter(1, "timeout", MARKER); s.hangRead("^review$");
  await assert.rejects(h.submit(planSubmit([draft(1)], "u1", "b1", 1)), /answer was lost/);
  assert.deepEqual([got.ids(), got.failed], [[], 1], "not shown, and the page is told a read got no answer");
  s.hangRead(null); got.w.retry(); await wait(30); assert.deepEqual([got.ids(), got.failed], [["d1-101"], 0]);
});

test("a marker that lands only after its error, and after the list was read back without it: an error first, then submitted when a snapshot has it; Submit again in between is the same batch", async () => {
  for (const again of [false, true]) {
    const { h, s } = await opened({}), got = seen_(h), plan = planSubmit([draft(1)], "u1", "b1", 1); await tick(); s.failAfter(1, "timeout", MARKER, 80);
    await assert.rejects(h.submit(plan), /answer was lost/); await tick(); assert.deepEqual(got.ids(), []);
    if (again) await h.submit(plan); await wait(120); assert.deepEqual(got.ids(), ["d1-101"]); assert.equal(Object.keys(s.docs("review")).length, 2);
  }
});

test("a refused marker that is still in our snapshots after the error is not shown when another batch's marker arrives, nor when another Submit is answered", async () => {
  const { h, s } = await opened({ refusalLag: 300 }, 50), got = seen_(h); await tick(); s.failWrite(1, "invalid_argument", MARKER);
  await assert.rejects(h.submit(planSubmit([draft(1)], "u1", "b1", 1)), /refused/);
  s.put("review/b2", { status: "submitted", count: 0, at: 5 }); await h.submit(planSubmit([draft(3)], "u1", "b3", 1)); await wait(400);
  assert.ok(got.log.every(n => n <= 1), "not for a moment"); assert.deepEqual(got.ids(), ["d3-103"]);
});

test("a marker that lands after its error, while another marker of ours is still out, is shown once nothing is pending", async () => {
  const { h, s } = await opened({}), got = seen_(h); await tick(); s.failAfter(1, "timeout", MARKER, 40);
  await assert.rejects(h.submit(planSubmit([draft(1)], "u1", "b1", 1)), /answer was lost/);
  s.slow("^review/b2$", 100); await h.submit(planSubmit([draft(2)], "u1", "b2", 1)); await wait(20); assert.deepEqual(got.ids(), ["d1-101", "d2-102"]);
});

test("a batch that is shown already stays listened to while it is submitted again, also when that gives an error", async () => {
  for (const lost of [false, true]) {
    const { h, s } = await opened({ noPending: true }, 50), got = seen_(h), plan = planSubmit([draft(1)], "u1", "b1", 1); await tick(); await h.submit(plan); await wait(20);
    if (lost) { s.failAfter(1, "timeout", MARKER); await assert.rejects(h.submit(plan), /answer was lost/); s.put("review/b2", { status: "submitted", count: 0, at: 5 }); await wait(20); } else await h.submit(plan);
    s.put("review/b1/comments/d2", { ...draft(2), batch: "b1" }); await wait(20); assert.deepEqual(got.ids(), ["d1-101", "d2"], String(lost));
  }
});

test("a write is tried once more after resource_exhausted or unavailable, after a short wait; not twice, and not after any other error", async () => {
  for (const code of ["resource_exhausted", "unavailable"]) {
    const { h, s } = await opened(); s.failWrite(1, code); const t = Date.now();
    await h.putDraft("d1", draft(1)); assert.equal(s.log.length, 1, code); assert.ok(Date.now() - t >= 200, "not at once");
    s.failWrite(1, code); await h.submit(planSubmit([draft(1)], "u1", "b1", 1)); s.failWrite(1, code, MARKER); await h.submit(planSubmit([draft(1)], "u1", "b2", 1));
    assert.deepEqual(Object.keys(s.docs("review")).sort(), ["review/b1", "review/b1/comments/d1-101", "review/b2", "review/b2/comments/d1-101"], "rows and markers too: " + code);
  }
  for (const code of ["invalid_argument", "quota_exceeded", "revoked", "not_granted", "timeout"]) {
    const { h, s } = await opened(); s.failWrite(1, code); await assert.rejects(h.putDraft("d1", draft(1)), { code }); assert.equal(s.log.length, 0, code);
  }
  const { h, s } = await opened(); s.failWrite(1, "unavailable"); const p = h.dropDraft("d1"); p.catch(() => {}); await wait(50); s.failWrite(1, "unavailable");
  await assert.rejects(p, { code: "unavailable" });
});

test("only an attempt that ended in unavailable may still land: unsure() is called for it, once, before the second is made, by every write of a draft or a mark", async () => {
  for (const code of ["resource_exhausted", "unavailable"]) for (const [name, ...args] of [["putDraft", "d1", draft(1)], ["editDraft", "d1", { body: "x" }], ["dropDraft", "d1"], ["putMark", "m1", { node: "A1", at: 1 }], ["putMark", "m1", null]]) {
    const { h, s } = await opened(); await h.putDraft("d1", draft(1)); s.failWrite(1, code); const seen = []; await h[name](...args, () => seen.push(s.log.length)); assert.deepEqual([seen, s.log.length], [code === "unavailable" ? [1] : [], 2], name + " " + code);
  }
});

test("a drafts listener that ends with an error says so once, and is not followed by the 'no answer' of a list that is late", async () => {
  const { h, s } = await opened({ hangRead: "drafts$" }, 60), got = []; h.watchDrafts(() => {}, e => got.push(e.code), () => got.push("late"));
  await wait(120); assert.deepEqual(got, ["late"]);
  const b = await opened({ failRead: "drafts$" }, 60), got2 = []; b.h.watchDrafts(() => {}, e => got2.push(e.code), () => got2.push("late"));
  await wait(120); assert.deepEqual(got2, ["unavailable"]);
});

test("what a Submit wrote is there at once, one row each, until a snapshot holds it: the comments never vanish in between, and a retried Submit shows them once", async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const lag of [{ snapshotLag: 150 }, { readDelay: { pattern: "/comments$", ms: 150 } }]) {
    const { h, s } = await opened(lag, 2000); let got = [], failed = 0;
    h.watchShared((l, n, f) => { got = l; failed = f; }); await tick();
    const plan = planSubmit([draft(1), draft(2)], "u1", "b1", 9), shown = () => got.map(c => [c.batch, c.id, c.body]).sort(), want = [["b1", "d1-101", "comment 1"], ["b1", "d2-102", "comment 2"]];
    s.failWrite(3); await assert.rejects(h.submit(plan), /refused/); assert.deepEqual(shown(), [], "no marker, so nothing is shown as submitted");
    await h.submit(plan); assert.deepEqual(shown(), want, "at once");
    await h.submit(plan); assert.deepEqual(shown(), want, "the same batch again");
    await wait(400); assert.deepEqual([shown(), failed], [want, 0], "and once the snapshots are in");
    s.remove("review/b1/comments/d1-101"); await wait(200); assert.deepEqual(shown(), want.slice(1), "from then on the snapshot is what counts");
  }
});
