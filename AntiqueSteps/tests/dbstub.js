// A stand-in for the page side of the artifact database, `claude.use("db")` and `claude.use("user")`, in memory. The real service cannot be
// reached from here, so every test of the page's comments runs against this, written from the shapes in .village/artifact-notes.md:
//   db.collection(path).doc(id) / .add(data) / .onSnapshot(fn, err)   db.doc(path).set(data) / .update(patch) / .delete() / .get()
// A snapshot is {docs: [{id, data()}]} of the direct children of the collection, delivered asynchronously, once at once and again after any write under it.
// makeStub({uid, seed, hot, hotData, noDb, hang, userError}) -> {claude, log, docs(prefix), put(path, data), failWrite(n)}
//   uid: the `user` capability's id (null: no `user` capability); seed: {path: data} to start with; hot: the viewer's hot reload (snapshot/ready) is present, and hotData is the state it hands back to ready();
//   noDb: claude.use("db") gives null (not declared, or signed out); hang: claude.use("db") never answers (offline).
//   userError: "throw" or "hang": claude.use("user") rejects, or never answers.   userId: the capability is there but id() gives "null", "empty" (""), "undef", or rejects ("reject"), or never answers ("hang").
//   cacheFirst: a listener's first snapshot is an empty one with metadata.fromCache true (as an offline cache may give), the real one follows 20 ms later with fromCache false.
//   snapshotLag: ms; after a write, listeners get its snapshot (the docs as they were when it landed, so a later write's answer can come before an earlier write's snapshot) this much AFTER
//   the write's own answer (0: the snapshot comes first, as it does when a service sends it before the ack).
//   readDelay: {pattern, ms}: the real first snapshot of a collection whose path matches comes ms late.
//   failRead: a regex; a listener on a matching collection gets an error at once instead of a snapshot (failRead(null) lets later ones through).
//   hangRead: a regex; a collection whose path matches never answers (hangRead(null) on the stub lets later listeners through).
//   jitter(seed, max): every write waits a seeded random 0..max ms (the same seed, the same waits).   inflight(): writes started and not finished.   slow(pattern, ms): later writes to a path matching the regex wait ms first.
//   Paths follow the service's grammar (db capability docs, contract 0.2.111): a document has an even number of segments, a collection an odd one; a segment is ASCII letters, digits and _ - . ~ : @ +,
//   not . or .. alone, at most 200 bytes; a path at most 1000 bytes and 16 segments. doc() and collection() throw a TypeError at once otherwise. seed, put and remove play the database's own contents: they need a document's number of segments, but take any id (a hostile one, say).
//   log: every write, in order, as {op: "set"|"update"|"delete", path, data}; failWrite(n): the n-th write from now on throws once, and is not applied.
const checkPath = (path, kind, anyId = false) => {
  const segs = String(path).split("/"), why = segs.length % 2 !== (kind === "document" ? 0 : 1) ? `${segs.length} segments` : anyId ? null : segs.length > 16 ? "more than 16 segments" : String(path).length > 1000 ? "more than 1000 bytes"
    : segs.some(x => !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(x) || x === "." || x === "..") ? "a segment that is not allowed" : null;
  if (why) throw new TypeError(`stub: not a ${kind} path (${why}): ${path}`);
  return path;
};
function makeStub({ uid = "u1", seed = {}, hot = false, hotData = null, noDb = false, hang = false, userError = null, userId = null, cacheFirst = false, hangRead = null, snapshotLag = 0, readDelay = null, failRead = null } = {}) {
  const store = new Map(Object.entries(seed).map(([p, d]) => [checkPath(p, "document", true), structuredClone(d)])), watchers = [], log = [];
  let failing = 0, failingAfter = 0, slows = [], jit = null, inflight = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const childOf = (coll, p) => p.startsWith(coll + "/") && !p.slice(coll.length + 1).includes("/");
  const notify = path => watchers.filter(w => childOf(w.coll, path)).forEach(w => { if (!snapshotLag) return queueMicrotask(() => w.send()); inflight++; const docs = w.build(); setTimeout(() => { inflight--; if (watchers.includes(w)) w.send(docs); }, snapshotLag); });   // the snapshot is what the store held when the write landed
  const write = async (op, path, data) => {
    inflight++; try { await write_(op, path, data); } finally { inflight--; }
  };
  const write_ = async (op, path, data) => {
    const slow = slows.find(x => x.re.test(path)); if (slow) await sleep(slow.ms);
    if (jit) await sleep(jit());
    if (failing && --failing === 0) throw new Error("stub: write refused");
    const late = failingAfter && --failingAfter === 0;   // failAfter(n): the n-th write is applied, but its answer is an error (a timeout that came true after all)
    log.push({ op, path, data: data === undefined ? undefined : structuredClone(data) });
    if (op === "delete") store.delete(path);
    else if (op === "update") { if (!store.has(path)) throw new Error("stub: update of a missing doc " + path); store.set(path, { ...store.get(path), ...structuredClone(data) }); }
    else store.set(path, structuredClone(data));
    notify(path);
    if (late) throw new Error("stub: the answer was lost");
  };
  const doc = path => (checkPath(path, "document"), { id: path.split("/").at(-1), set: d => write("set", path, d), update: d => write("update", path, d), delete: () => write("delete", path),
    get: async () => ({ exists: store.has(path), data: () => structuredClone(store.get(path)) }) });
  const collection = coll => (checkPath(coll, "collection"), { doc: id => doc(coll + "/" + id), add: async d => { const id = "a" + (++added); await write("set", coll + "/" + id, d); return doc(coll + "/" + id); },
    onSnapshot(fn, errFn) {
      if (failRead && new RegExp(failRead).test(coll)) { queueMicrotask(() => errFn?.(new Error("stub: read refused"))); return () => {}; }
      if (hangRead && new RegExp(hangRead).test(coll)) return () => {};
      const build = () => [...store].filter(([p]) => childOf(coll, p)).map(([p, d]) => ({ id: p.split("/").at(-1), data: () => structuredClone(d) }));
      const send = docs => fn({ metadata: { fromCache: false }, docs: docs ?? build() });
      watchers.push({ coll, send, build });
      const delay = readDelay && new RegExp(readDelay.pattern).test(coll) ? readDelay.ms : cacheFirst ? 20 : 0;
      if (cacheFirst) queueMicrotask(() => fn({ metadata: { fromCache: true }, docs: [] }));
      if (delay) setTimeout(() => { if (watchers.some(w => w.send === send)) send(); }, delay); else queueMicrotask(send);
      return () => watchers.splice(watchers.findIndex(w => w.send === send), 1);
    } });
  let added = 0;
  const db = { collection, doc };
  const claude = { use: name => name === "db" ? (hang ? new Promise(() => {}) : Promise.resolve(noDb ? null : db)) : name === "user" ? (userError === "throw" ? Promise.reject(new Error("stub: user capability failed")) : userError === "hang" ? new Promise(() => {}) : Promise.resolve(userId ? { id: () => userId === "reject" ? Promise.reject(new Error("stub: no id")) : userId === "hang" ? new Promise(() => {}) : Promise.resolve({ null: null, empty: "", undef: undefined }[userId]) } : uid ? { id: async () => uid } : null)) : Promise.resolve(null) };
  if (hot) claude.hot = { snapshot: f => { stub.snap = f; }, ready: f => { stub.start = f; f(hotData ?? {}); } };
  const stub = { claude, log, remove: p => { store.delete(checkPath(p, "document", true)); notify(p); }, put: (p, d) => { store.set(checkPath(p, "document", true), structuredClone(d)); notify(p); }, failWrite: n => { failing = n; }, failAfter: n => { failingAfter = n; }, watching: () => watchers.length, inflight: () => inflight, hangRead: p => { hangRead = p; }, failRead: p => { failRead = p; },
    jitter: (seed, max) => { let a = seed; jit = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 * max; }; }, slow: (pattern, ms) => { slows.push({ re: new RegExp(pattern), ms }); },
    docs: prefix => Object.fromEntries([...store].filter(([p]) => p.startsWith(prefix)).map(([p, d]) => [p, structuredClone(d)])) };
  return stub;
}
if (typeof module !== "undefined") module.exports = { makeStub };
