// A stand-in for the page side of the artifact database, `claude.use("db")` and `claude.use("user")`, in memory. The real service cannot be
// reached from here, so every test of the page's comments runs against this, written from the documented rules for page code (db capability docs, contract 0.2.111):
//   db.collection(path).doc(id) / .add(data) / .onSnapshot(fn, err)   db.doc(path).set(data) / .update(patch) / .delete() / .get()
// A snapshot is {docs: [{id, data()}], metadata: {fromCache, hasPendingWrites}} of the direct children of the collection, frozen and in id order, delivered asynchronously, once at once and
// again after any write under it. This page's OWN writes show in it at once, before they are answered (hasPendingWrites), and roll back if they are refused; put() and remove() are other
// writers', which show when they land. An error has a `code`. At most 64 listeners: the 65th gets resource_exhausted. A write takes plain JSON only.
// makeStub({uid, seed, hot, hotData, noDb, hang, userError}) -> {claude, log, docs(prefix), put(path, data), failWrite(n)}
//   uid: the `user` capability's id (null: no `user` capability); seed: {path: data} to start with; hot: the viewer's hot reload (snapshot/ready) is present, and hotData is the state it hands back to ready();
//   noDb: claude.use("db") gives null (not declared, or signed out); hang: claude.use("db") never answers (offline).
//   userError: "throw" or "hang": claude.use("user") rejects, or never answers.   userId: the capability is there but id() gives "null", "empty" (""), "undef", or rejects ("reject"), or never answers ("hang").
//   cacheFirst: a listener's first snapshot is an empty one with metadata.fromCache true (as an offline cache may give), the real one follows 20 ms later with fromCache false.
//   canWrite: what user.can("data.write") answers (null: it cannot say).   noPending: snapshots do not carry hasPendingWrites, or with "false" always say false (nobody has seen the real service send it).
//   refusalLag: ms; a refused write leaves this page's snapshots this much AFTER the refusal (0: before it). An option because the docs do not say which comes first.
//   snapshotLag: ms; after a write lands, listeners get its snapshot (the docs as they were when it landed, so a later write's answer can come before an earlier write's snapshot) this much AFTER
//   the write's own answer (0: the snapshot comes first, as it does when a service sends it before the ack). An option because the docs do not say which comes first.
//   readDelay: {pattern, ms}: the real first snapshot of a collection whose path matches comes ms late.
//   failRead: a regex; a listener on a matching collection gets an error at once instead of a snapshot (failRead(null) lets later ones through).
//   hangRead: a regex; a collection whose path matches never answers (hangRead(null) on the stub lets later listeners through).
//   cacheOnly(pattern): from now on the snapshots of a matching collection say fromCache: true and hold only its first half, as a collection too large to read whole does (cacheOnly(null): no more).
//   jitter(seed, max): every write waits a seeded random 0..max ms (the same seed, the same waits).   inflight(): writes started and not finished.   slow(pattern, ms): later writes to a path matching the regex wait ms first.
//   Paths follow the service's grammar (db capability docs, contract 0.2.111): a document has an even number of segments, a collection an odd one; a segment is ASCII letters, digits and _ - . ~ : @ +,
//   not . or .. alone, at most 200 bytes; a path at most 1000 bytes and 16 segments. doc() and collection() throw a TypeError at once otherwise. seed, put and remove play the database's own contents: they need a document's number of segments, but take any id (a hostile one, say).
//   log: every write, in order, as {op: "set"|"update"|"delete", path, data}.   failWrite(n, code, pattern): the n-th write from now on (of those to a path matching the regex) throws once, and is not
//   applied.   failAfter(n, code, pattern, ms): it is applied (at once, or ms after the answer), but its answer is an error (a timeout that came true after all; "timeout" is no documented code, so the page does not retry it), or with the
//   code "never" does not come at all.   endRead(pattern, code): the listeners on matching collections end with an error.
const checkPath = (path, kind, anyId = false) => {
  const segs = String(path).split("/"), why = segs.length % 2 !== (kind === "document" ? 0 : 1) ? `${segs.length} segments` : anyId ? null : segs.length > 16 ? "more than 16 segments" : String(path).length > 1000 ? "more than 1000 bytes"
    : segs.some(x => !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(x) || x === "." || x === "..") ? "a segment that is not allowed" : null;
  if (why) throw new TypeError(`stub: not a ${kind} path (${why}): ${path}`);
  return path;
};
const failure = (code, message) => Object.assign(new Error("stub: " + message), { code });
const frozen = o => { if (o && typeof o === "object") { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };
const isJson = v => v === null || ["string", "boolean"].includes(typeof v) || Number.isFinite(v) || typeof v === "object" && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) && Object.values(v).every(isJson);
function makeStub({ uid = "u1", seed = {}, hot = false, hotData = null, noDb = false, hang = false, userError = null, userId = null, cacheFirst = false, hangRead = null, snapshotLag = 0, readDelay = null, failRead = null, canWrite = true, noPending = false, refusalLag = 0 } = {}) {
  const store = new Map(Object.entries(seed).map(([p, d]) => [checkPath(p, "document", true), structuredClone(d)])), watchers = [], log = [], pend = [];
  let partial = null, failing = null, failingAfter = null, slows = [], jit = null, inflight = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const childOf = (coll, p) => p.startsWith(coll + "/") && !p.slice(coll.length + 1).includes("/");
  const apply = (m, { op, path, data }) => op === "delete" ? m.delete(path) : op === "set" ? m.set(path, data) : m.has(path) && m.set(path, { ...m.get(path), ...data });
  const view = () => { const m = new Map(store); pend.forEach(o => apply(m, o)); return m; };   // what this page sees: the store, and its own writes that are still out
  const showNow = path => watchers.filter(w => childOf(w.coll, path)).forEach(w => queueMicrotask(() => watchers.includes(w) && w.send()));
  const notify = path => { if (!snapshotLag) return showNow(path); watchers.filter(w => childOf(w.coll, path)).forEach(w => { inflight++; const snap = w.build(); setTimeout(() => { inflight--; if (watchers.includes(w)) w.send(snap); }, snapshotLag); }); };   // the snapshot is what the page saw when the write landed
  const due = (f, path) => f && f.re.test(path) && --f.n === 0;
  const write = async (op, path, data) => {
    if (op !== "delete" && !isJson(data)) throw failure("invalid_argument", "not plain JSON: " + path);
    const o = { op, path, data: structuredClone(data) }, settle = () => { const i = pend.indexOf(o); if (i >= 0) pend.splice(i, 1); return i >= 0; };
    let answer; pend.push(o); showNow(path); inflight++;
    try { answer = await write_(op, path, data, settle); } catch (e) { const undo = () => { if (settle()) showNow(path); }; if (refusalLag) { inflight++; setTimeout(() => { inflight--; undo(); }, refusalLag); } else undo(); throw e; } finally { inflight--; }
    if (answer === "never") await new Promise(() => {}); else if (answer) throw failure(answer, "the answer was lost");
  };
  const write_ = async (op, path, data, settle) => {
    const slow = slows.find(x => x.re.test(path)); if (slow) await sleep(slow.ms);
    if (jit) await sleep(jit());
    if (due(failing, path)) throw failure(failing.code, "write refused");
    const late = due(failingAfter, path);
    if (op === "update" && !store.has(path)) throw failure("invalid_argument", "update of a missing doc " + path);
    const land = () => { log.push({ op, path, data: data === undefined ? undefined : structuredClone(data) }); apply(store, { op, path, data: structuredClone(data) }); settle(); notify(path); };
    if (late && failingAfter.ms) { inflight++; setTimeout(() => { inflight--; land(); }, failingAfter.ms); throw failure(failingAfter.code, "the answer was lost"); }
    land();
    return late && failingAfter.code;
  };
  const doc = path => (checkPath(path, "document"), { id: path.split("/").at(-1), set: d => write("set", path, d), update: d => write("update", path, d), delete: () => write("delete", path),
    get: async () => ({ exists: store.has(path), data: () => structuredClone(store.get(path)) }) });
  const collection = coll => (checkPath(coll, "collection"), { doc: id => doc(coll + "/" + id), add: async d => { const id = "a" + (++added); await write("set", coll + "/" + id, d); return doc(coll + "/" + id); },
    onSnapshot(fn, errFn) {
      if (failRead && new RegExp(failRead).test(coll)) { queueMicrotask(() => errFn?.(failure("unavailable", "read refused"))); return () => {}; }
      if (watchers.length >= 64) { queueMicrotask(() => errFn?.(failure("resource_exhausted", "more than 64 listeners"))); return () => {}; }
      if (hangRead && new RegExp(hangRead).test(coll)) return () => {};
      const build = () => ({ metadata: { fromCache: false, ...(noPending !== true && { hasPendingWrites: !noPending && pend.some(o => childOf(coll, o.path)) }) },
        docs: [...view()].filter(([p]) => childOf(coll, p)).map(([p, d]) => { const f = frozen(structuredClone(d)); return { id: p.split("/").at(-1), data: () => f }; }).sort((a, b) => a.id < b.id ? -1 : 1) });
      const send = (snap = build()) => fn(frozen(partial?.test(coll) ? { metadata: { ...snap.metadata, fromCache: true }, docs: snap.docs.slice(0, snap.docs.length / 2) } : snap));
      watchers.push({ coll, send, build, errFn });
      const delay = readDelay && new RegExp(readDelay.pattern).test(coll) ? readDelay.ms : cacheFirst ? 20 : 0;
      if (cacheFirst) queueMicrotask(() => fn({ metadata: { fromCache: true }, docs: [] }));
      if (delay) setTimeout(() => { if (watchers.some(w => w.send === send)) send(); }, delay); else queueMicrotask(send);
      return () => { const i = watchers.findIndex(w => w.send === send); if (i >= 0) watchers.splice(i, 1); };
    } });
  let added = 0;
  const db = { collection, doc };
  const claude = { use: name => name === "db" ? (hang ? new Promise(() => {}) : Promise.resolve(noDb ? null : db)) : name === "user" ? (userError === "throw" ? Promise.reject(new Error("stub: user capability failed")) : userError === "hang" ? new Promise(() => {}) : Promise.resolve(userId ? { id: () => userId === "reject" ? Promise.reject(new Error("stub: no id")) : userId === "hang" ? new Promise(() => {}) : Promise.resolve({ null: null, empty: "", undef: undefined }[userId]) } : uid ? { id: async () => uid, can: async () => canWrite } : null)) : Promise.resolve(null) };
  if (hot) claude.hot = { snapshot: f => { stub.snap = f; }, ready: f => { stub.start = f; f(hotData ?? {}); } };
  const stub = { claude, log, remove: p => { store.delete(checkPath(p, "document", true)); notify(p); }, put: (p, d) => { store.set(checkPath(p, "document", true), structuredClone(d)); notify(p); }, failWrite: (n, code = "invalid_argument", pattern = ".") => { failing = { n, code, re: new RegExp(pattern) }; }, failAfter: (n, code = "timeout", pattern = ".", ms = 0) => { failingAfter = { n, code, ms, re: new RegExp(pattern) }; },
    endRead: (pattern, code = "resource_exhausted") => watchers.filter(w => new RegExp(pattern).test(w.coll)).forEach(w => { watchers.splice(watchers.indexOf(w), 1); w.errFn?.(failure(code, "the listener ended")); }), watching: () => watchers.length, inflight: () => inflight, hangRead: p => { hangRead = p; }, cacheOnly: p => { partial = p && new RegExp(p); }, failRead: p => { failRead = p; },
    jitter: (seed, max) => { let a = seed; jit = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 * max; }; }, slow: (pattern, ms) => { slows.push({ re: new RegExp(pattern), ms }); },
    docs: prefix => Object.fromEntries([...store].filter(([p]) => p.startsWith(prefix)).map(([p, d]) => [p, structuredClone(d)])) };
  return stub;
}
if (typeof module !== "undefined") module.exports = { makeStub };
