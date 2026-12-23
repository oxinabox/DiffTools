const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js"), { makeStub } = require("./dbstub.js");
const { openDb, planSubmit } = load(["openDb", "planSubmit"], "AntiqueSteps/js/db.js");
const tick = () => new Promise(r => setTimeout(r, 5));

const draft = (n, extra = {}) => ({ id: "d" + n, node: "A1", commit: null, tip: "tip1", path: "a.py", side: "new", line: n, text: "line " + n, key: "k" + n, body: "comment " + n, author: "u1", at: 100 + n, ...extra });
const opened = async (opts, ...args) => { const s = makeStub(opts); return { s, h: await openDb(s.claude, ...args) }; };

test("openDb: null without the db capability (not declared, or signed out); a hung db gives up", async () => {
  assert.equal(await openDb(makeStub({ noDb: true }).claude), null);
  assert.equal(await openDb(undefined), null);
  assert.equal(await openDb({}), null);
  assert.equal(await openDb(makeStub({ hang: true }).claude, 20), null);
});

test("openDb: the user's id is the author, and drafts live under data/users/<id>; with no user capability the author is null", async () => {
  const { h, s } = await opened({ uid: "u_42" });
  assert.equal(h.author, "u_42");
  await h.putDraft("d1", draft(1));
  assert.deepEqual(Object.keys(s.docs("")), ["data/users/u_42/lists/drafts/d1"]);
  const anon = await opened({ uid: null });
  assert.equal(anon.h.author, null);
  await anon.h.putDraft("d1", draft(1));
  assert.deepEqual(Object.keys(anon.s.docs("")), ["drafts/d1"]);   // shared path, since there is no id to make a private one from
});

test("openDb: a user id that cannot be part of a path is an error at once, which the page shows, not a list that never loads", async () => {
  for (const uid of ["a/b", "a b", ".."]) await assert.rejects(openDb(makeStub({ uid }).claude), TypeError, uid);
});

test("drafts: save, edit and delete leave exactly the expected docs", async () => {
  const { h, s } = await opened();
  const P = "data/users/u1/lists/drafts/";
  await h.putDraft("d1", draft(1)); await h.putDraft("d2", draft(2));
  assert.deepEqual(Object.keys(s.docs(P)), [P + "d1", P + "d2"]);
  await h.editDraft("d1", "new words");
  assert.equal(s.docs(P)[P + "d1"].body, "new words");
  assert.equal(s.docs(P)[P + "d1"].path, "a.py");   // an edit changes the text only
  await h.dropDraft("d2");
  assert.deepEqual(Object.keys(s.docs(P)), [P + "d1"]);
  assert.deepEqual(s.log.map(w => w.op), ["set", "set", "update", "delete"]);
});

test("watchDrafts hears every change, with the doc id", async () => {
  const { h } = await opened(), seen = [];
  h.watchDrafts(list => seen.push(list.map(d => d.id + ":" + d.body)));
  await tick(); await h.putDraft("d1", draft(1)); await tick(); await h.editDraft("d1", "x"); await tick(); await h.dropDraft("d1"); await tick();
  assert.deepEqual(seen, [[], ["d1:comment 1"], ["d1:x"], []]);
});

test("planSubmit: one shared row per draft under review/<batch>/comments, then a marker doc review/<batch> saying submitted", () => {
  const plan = planSubmit([draft(1), draft(2, { commit: "c0ffee", tip: "c0ffee" })], "u1", "b9", 555);
  assert.deepEqual(plan.rows.map(r => r.path), ["review/b9/comments/d1", "review/b9/comments/d2"]);
  assert.equal(plan.marker.path, "review/b9");
  assert.deepEqual(plan.marker.data, { status: "submitted", count: 2, author: "u1", at: 555, tips: { A1: "tip1" } });   // a commit's comment says nothing of the node's tip
  assert.equal(plan.rows[0].data.batch, "b9");
  assert.equal(plan.rows[0].data.body, "comment 1");
  assert.equal("status" in plan.rows[0].data, false, "a row has no status of its own: a half-written batch must not look submitted");
});

test("submit writes all the shared rows first and the marker last", async () => {
  const { h, s } = await opened();
  await h.submit(planSubmit([draft(1), draft(2), draft(3)], "u1", "b1", 1));
  assert.deepEqual(s.log.map(w => w.path), ["review/b1/comments/d1", "review/b1/comments/d2", "review/b1/comments/d3", "review/b1"]);
  assert.equal(s.log.at(-1).data.status, "submitted");
});

test("a failure on the 2nd write leaves no marker; the same batch retried writes the rest, with no duplicate rows", async () => {
  const { h, s } = await opened(), plan = planSubmit([draft(1), draft(2), draft(3)], "u1", "b1", 1);
  s.failWrite(2);
  await assert.rejects(h.submit(plan), /refused/);
  assert.equal("review/b1" in s.docs("review"), false, "no marker, so nothing is submitted");
  await h.submit(plan);
  assert.deepEqual(Object.keys(s.docs("review")).sort(), ["review/b1", "review/b1/comments/d1", "review/b1/comments/d2", "review/b1/comments/d3"]);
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

test("openDb: a user capability that errors or hangs does not fall back to the shared drafts path; only a missing one does", async () => {
  await assert.rejects(openDb(makeStub({ userError: "throw" }).claude), /user capability failed/);
  await assert.rejects(openDb(makeStub({ userError: "hang" }).claude, 30), /user capability did not answer/);
  assert.equal((await openDb(makeStub({ uid: null }).claude)).author, null);
});

test("openDb: a user capability that is there but gives no usable id (null, empty, undefined, a rejection, no answer) fails closed too", async () => {
  for (const userId of ["null", "empty", "undef"]) await assert.rejects(openDb(makeStub({ userId }).claude), /no user id/, userId);
  await assert.rejects(openDb(makeStub({ userId: "reject" }).claude), /no id/);
  await assert.rejects(openDb(makeStub({ userId: "hang" }).claude, 30), /user id did not answer/);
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

test("watchShared shows every submitted batch, 45 of them: the newest 40 are listened to live, older ones are read once and let go", async () => {
  const seed = {};
  for (let i = 1; i <= 45; i++) { seed["review/b" + i] = { status: "submitted", count: 1, at: i }; seed[`review/b${i}/comments/c${i}`] = { ...draft(1), batch: "b" + i, author: "u1" }; }
  const { h, s } = await opened({ seed }); let got = [], errs = [];
  h.watchShared(l => { got = l; }, e => errs.push(e.message));
  for (let i = 0; i < 80; i++) await tick();
  assert.equal(got.length, 45, "no batch is missing, the oldest included");
  assert.deepEqual(errs, []);
  assert.ok(s.watching() <= 41, "at most the marker list and the newest 40 batches stay subscribed: " + s.watching());
  s.put("review/b46/comments/c46", { ...draft(1), batch: "b46", author: "u1" }); s.put("review/b46", { status: "submitted", count: 1, at: 46 });   // a new submit
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(got.length, 46); assert.ok(s.watching() <= 41, "still: " + s.watching());
});

const many = n => { const seed = {}; for (let i = 1; i <= n; i++) { seed["review/b" + i] = { status: "submitted", count: 1, at: i }; seed[`review/b${i}/comments/c${i}`] = { ...draft(1), batch: "b" + i, author: "u1" }; } return seed; };

test("an older batch's first answer from the cache (empty) is not taken as final: all 45 batches come", async () => {
  const { h } = await opened({ seed: many(45), cacheFirst: true }, 500); let got = [], failed = -1;
  h.watchShared((l, n, f) => { got = l; failed = f; });
  for (let i = 0; i < 200 && got.length < 45; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(got.length, 45, "batches 1-5, which are read once, are there although each first answered empty from the cache");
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

test("a live batch pushed out of the newest 40 before its rows have arrived is read once, not lost", async () => {
  const { h, s } = await opened({ seed: many(40), readDelay: { pattern: "^review/b\\d+/comments$", ms: 150 } }, 2000); let got = [], failed = -1;
  h.watchShared((l, n, f) => { got = l; failed = f; });
  await new Promise(r => setTimeout(r, 30));   // the markers are in, no batch's rows yet
  s.put("review/b41/comments/c41", { ...draft(1), batch: "b41", author: "u1" }); s.put("review/b41", { status: "submitted", count: 1, at: 41 });   // b1 is now the 41st
  for (let i = 0; i < 100 && got.length < 41; i++) await new Promise(r => setTimeout(r, 20));
  assert.equal(got.length, 41, "b1 included"); assert.ok(got.some(c => c.batch === "b1")); assert.equal(failed, 0);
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
