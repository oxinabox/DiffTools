// The stand-in database refuses the paths the real one refuses (the page's paths are tested against it, so a wrong one must not pass here).
const test = require("node:test"), assert = require("node:assert/strict"), { makeStub } = require("./dbstub.js");

test("doc() takes an even number of segments and collection() an odd one, of the allowed characters and sizes; anything else is a TypeError at once", async () => {
  const s = makeStub(), db = await s.claude.use("db"), A = "a".repeat(200);
  for (const p of ["review/b1", "data/users/u_1/lists/drafts/v-A1", "a/~b:@+.c", `review/${A}`]) { db.doc(p); assert.throws(() => db.collection(p), TypeError, p); }
  for (const p of ["review", "drafts", "review/b1/comments", "data/users/u_1/lists/drafts"]) { db.collection(p); assert.throws(() => db.doc(p), TypeError, p); }
  for (const p of ["review/a b", "review/", "review/ä", "review/.", "review/..", "review/a%2Fb", `review/${A}a`, Array(18).fill("a").join("/"), Array(6).fill(A).join("/")]) assert.throws(() => db.doc(p), TypeError, p);
  assert.throws(() => db.collection("review").doc("x/y"), TypeError, "an id with a / in it is another path");
});

test("own writes show at once, marked pending, and roll back when refused; another writer's show when they land; docs are in id order and frozen", async () => {
  const s = makeStub({ seed: { "review/b": { n: 1 }, "review/a": { n: 2 } } }), db = await s.claude.use("db"), seen = [], tick = () => new Promise(r => setTimeout(r, 5));
  db.collection("review").onSnapshot(q => seen.push([q.docs.map(d => d.id).join(""), q.metadata.hasPendingWrites, q])); await tick();
  assert.deepEqual(seen.at(-1).slice(0, 2), ["ab", false]); assert.throws(() => { "use strict"; seen.at(-1)[2].docs[0].data().n = 5; }, TypeError);
  s.slow("review/c", 30); s.failWrite(1); const p = db.doc("review/c").set({}); await tick(); assert.deepEqual(seen.at(-1).slice(0, 2), ["abc", true]);
  await assert.rejects(p, { code: "invalid_argument" }); await tick(); assert.deepEqual(seen.at(-1).slice(0, 2), ["ab", false]);
  s.put("review/d", {}); await tick(); assert.deepEqual(seen.at(-1).slice(0, 2), ["abd", false]);
  await assert.rejects(db.doc("review/e").set({ x: undefined }), { code: "invalid_argument" }); await assert.rejects(db.doc("review/e").update({ x: 1 }), { code: "invalid_argument" });
});

test("the 65th listener gets resource_exhausted; one that is let go makes room; endRead ends a listener with an error, once", async () => {
  const s = makeStub(), db = await s.claude.use("db"), errs = [], offs = Array.from({ length: 65 }, (_, i) => db.collection("review").onSnapshot(() => {}, e => errs.push(i + e.code)));
  await new Promise(r => setTimeout(r, 5)); assert.deepEqual(errs, ["64resource_exhausted"]); offs[64](); assert.equal(s.watching(), 64);
  offs[0](); offs[0](); assert.equal(s.watching(), 63); s.endRead("^review$", "revoked"); s.endRead("^review$", "revoked"); assert.equal(errs.length, 64);
});
