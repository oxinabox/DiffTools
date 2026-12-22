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
  assert.deepEqual(Object.keys(s.docs("")), ["data/users/u_42/drafts/d1"]);
  const anon = await opened({ uid: null });
  assert.equal(anon.h.author, null);
  await anon.h.putDraft("d1", draft(1));
  assert.deepEqual(Object.keys(anon.s.docs("")), ["drafts/d1"]);   // shared path, since there is no id to make a private one from
});

test("drafts: save, edit and delete leave exactly the expected docs", async () => {
  const { h, s } = await opened();
  const P = "data/users/u1/drafts/";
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
