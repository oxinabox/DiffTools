// Comments on a whole node, file or commit (scope): the record, where one goes after new commits, and that rows saved before there were any stay as they are. The page: wide.js.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js"), { makeStub } = require("./dbstub.js");
const { anchorKey, place, openDb, planSubmit, rowOk } = load(["anchorKey", "place", "openDb", "planSubmit", "rowOk"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/db.js");
const tick = () => new Promise(r => setTimeout(r, 5));

const base = { node: "A1", tip: "t1", key: "k", body: "Why?", author: "u1", at: 5 };
const line = { ...base, commit: null, path: "a.py", side: "new", line: 3, text: "x" };
const node = { ...base, scope: "node", commit: null };
const file = { ...base, scope: "file", commit: null, path: "a.py" };
const inCommit = { ...base, scope: "file", tip: "c1", commit: "c1", path: "a.py", subject: "Add a" };
const commit = { ...base, scope: "commit", tip: "c1", commit: "c1", subject: "Add a" };
const KINDS = { node, file, inCommit, commit };
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));

test("a row of each kind is accepted, and one without a scope is a line comment, as before", () => {
  for (const [k, r] of Object.entries({ line, ...KINDS })) assert.equal(rowOk(r), true, k);
});

test("a row that lacks a field its kind needs, or has one of another type, is refused", () => {
  const needs = { line: ["node", "commit", "tip", "path", "side", "line", "text", "key", "body", "at"], node: ["node", "tip", "key", "body", "at", "commit"], file: ["node", "tip", "key", "body", "at", "commit", "path"],
    inCommit: ["path", "subject", "commit"], commit: ["node", "tip", "key", "body", "at", "commit", "subject"] };
  for (const [k, fields] of Object.entries(needs)) for (const f of fields) for (const r of [without({ line, ...KINDS }[k], f), { ...{ line, ...KINDS }[k], [f]: { toString: 1 } }]) assert.equal(rowOk(r), false, `${k}: ${f}`);
  assert.equal(rowOk({ ...node, commit: "c1" }), false, "a node's comment is of no commit");
  assert.equal(rowOk({ ...commit, commit: null }), false, "a commit's comment names it");
  for (const scope of ["line", "", null, "toString", ["node"], 1]) assert.equal(rowOk({ ...line, ...commit, scope }), false, "scope " + JSON.stringify(scope));
});

test("anchorKey: a line's key is what it was before there were scopes; the others name their kind, and share no key", () => {
  assert.equal(anchorKey(line), '["t1","a.py","new",3,"x"]');
  const keys = [line, node, file, inCommit, commit, { ...file, path: "b.py" }, { ...file, tip: "t2" }, { ...file, path: "node" }].map(anchorKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(anchorKey(file), '["t1","file","a.py"]'); assert.equal(anchorKey(node), '["t1","node",null]');
});

// what the page offers after new commits: the node's heading, one file of the whole diff, a commit and the same file in it
const spots = [{ scope: "node", commit: null }, { scope: "file", commit: null, path: "a.py" }, { scope: "commit", commit: "c1" }, { scope: "file", commit: "c1", path: "a.py" }];
test("place: each kind finds its own heading, whatever its tip was", () => {
  for (const [i, c] of [node, file, commit, inCommit].entries()) assert.equal(place({ ...c, tip: "older" }, spots), spots[i], c.scope + i);
});
test("place: a file that is not in that diff any more, or a commit that is gone, is outdated: never another file, commit or diff", () => {
  assert.equal(place({ ...file, path: "renamed.py" }, spots), null);
  assert.equal(place({ ...inCommit, path: "b.py" }, spots), null);
  assert.equal(place({ ...commit, commit: "c2", tip: "c2" }, spots), null, "a rebased commit has another sha, and the same subject says nothing");
  assert.equal(place({ ...inCommit, commit: "c2" }, spots), null, "the file is still in the node's diff, but the comment was not made there");
  assert.equal(place(file, [line, { ...line, text: undefined }]), null, "and no line of the file");
});

test("drafts and submitted rows of every kind come back whole; a broken one is counted, not shown", async () => {
  const D = "data/users/u1/lists/drafts/", all = { line, ...KINDS }, seed = { [D + "bad"]: { ...file, path: 7 }, "review/b1": { status: "submitted", count: 5 }, "review/b1/comments/bad": { ...commit, subject: null, batch: "b1" } };
  for (const [k, r] of Object.entries(all)) { seed[D + k] = r; seed[`review/b1/comments/${k}-5`] = { ...r, batch: "b1" }; }
  const h = await openDb(makeStub({ seed }).claude); let drafts, shared;
  h.watchDrafts((l, n) => { drafts = [l, n]; }); h.watchShared((l, n) => { shared = [l, n]; }); await tick(); await tick();
  const back = l => Object.fromEntries(l.map(({ id, batch, ...r }) => [id.replace("-5", ""), r]));
  assert.deepEqual([back(drafts[0]), drafts[1]], [all, 1]); assert.deepEqual([back(shared[0]), shared[1]], [all, 1]);
});

test("planSubmit: one batch holds every kind; the marker's tips are those of the comments that are on no commit", () => {
  const ds = Object.entries({ line, ...KINDS }).map(([id, r]) => ({ id, ...r })), p = planSubmit(ds, "u1", "b1", 9);
  assert.deepEqual(p.rows.map(r => r.data), ds.map(({ id, ...r }) => ({ ...r, batch: "b1", author: "u1" })));
  assert.deepEqual([p.marker.data.count, p.marker.data.tips], [5, { A1: "t1" }]);
});
