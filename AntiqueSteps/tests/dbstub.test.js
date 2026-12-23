// The stand-in database refuses the paths the real one refuses (the page's paths are tested against it, so a wrong one must not pass here).
const test = require("node:test"), assert = require("node:assert/strict"), { makeStub } = require("./dbstub.js");

test("doc() takes an even number of segments and collection() an odd one, of the allowed characters and sizes; anything else is a TypeError at once", async () => {
  const s = makeStub(), db = await s.claude.use("db"), A = "a".repeat(200);
  for (const p of ["review/b1", "data/users/u_1/lists/drafts/v-A1", "a/~b:@+.c", `review/${A}`]) { db.doc(p); assert.throws(() => db.collection(p), TypeError, p); }
  for (const p of ["review", "drafts", "review/b1/comments", "data/users/u_1/lists/drafts"]) { db.collection(p); assert.throws(() => db.doc(p), TypeError, p); }
  for (const p of ["review/a b", "review/", "review/ä", "review/.", "review/..", "review/a%2Fb", `review/${A}a`, Array(18).fill("a").join("/"), Array(6).fill(A).join("/")]) assert.throws(() => db.doc(p), TypeError, p);
  assert.throws(() => db.collection("review").doc("x/y"), TypeError, "an id with a / in it is another path");
});
