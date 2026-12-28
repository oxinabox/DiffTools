// A write that ended in an error may still land, after a later one. The page's own state (no DOM: verdicts, comment drafts, read marks, Submit) against the db stub, on a clock that only these
// tests move, so the order of the landings is exact and a busy machine changes nothing.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path"), { makeStub } = require("./dbstub.js");
const JS = ["line", "cards", "files", "stack", "verdict", "mark", "db", "store", "writes", "comments", "verdicts", "marks"].map(f => fs.readFileSync(path.join(__dirname, "../js", f + ".js"), "utf8")).join("\n");
const [T1, T2] = ["a", "b"].map(c => c.repeat(40)), HOME = "data/users/u1/lists/", V = HOME + "drafts/v-A1";
const DATA = { main: "main", theme: "library", themes: [{ id: "library" }], nodes: [{ id: "A1", tip: T1, parents: [], commits: [], generated: [], diff: `diff --git a/f b/f\nindex ${T1}..${T2} 100644\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n-x\n+y\n` }] };
// the page's scripts with a document that has nothing in it but the data
const page = claude => new Function("document", "location", "window", "addEventListener", "review", JS + ";return { S, set, curOf, setVerdict, clearVerdict, saveCompose, inTurn, track, unsure, submit, left, withNewer, own, toggleMark, markNow, fileMark, startComments, DB: () => DB }")(
  { getElementById: () => ({ textContent: JSON.stringify(DATA) }), querySelectorAll: () => [], querySelector: () => null, activeElement: null, body: {} }, { search: "" }, { claude }, () => {}, null);

let run;   // run(ms): let that much of the page's time pass
const clock = t => {
  let now = 1.8e12, n = 0; const due = new Map(), real = setImmediate, settle = () => new Promise(r => real(() => real(r))), was = { setTimeout, clearTimeout, now: Date.now };
  globalThis.setTimeout = (f, ms = 0, ...a) => { due.set(++n, { at: now + (+ms || 0), f: () => f(...a) }); return n; }; globalThis.clearTimeout = id => { due.delete(id); }; Date.now = () => now;
  t.after(() => { globalThis.setTimeout = was.setTimeout; globalThis.clearTimeout = was.clearTimeout; Date.now = was.now; });
  run = async ms => { const end = now + ms; await settle(); for (;;) { const next = [...due].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break; due.delete(next[0]); now = Math.max(now, next[1].at); next[1].f(); await settle(); } now = end; };
};
const open = async opts => { const s = makeStub(opts ?? {}), p = page(s.claude); p.startComments(); await run(500); return { s, p, db: k => s.docs("")[k], reload: async () => (await open({ seed: s.docs("") })).p }; };
// what a comment is on, one of each kind; `each` runs a test of a comment's writes once for every kind (ON is the one of the running test), and what the drafts are on is checked wherever their words are
const KINDS = { line: { commit: null, path: "f", side: "new", line: 1, text: "y" }, node: { scope: "node", commit: null }, file: { scope: "file", commit: null, path: "f" }, "file in a commit": { scope: "file", commit: T2, subject: "S", path: "f" }, commit: { scope: "commit", commit: T2, subject: "S" } };
let ON; const each = (name, f) => { for (const [kind, on] of Object.entries(KINDS)) test(`${name} (${kind})`, t => { ON = on; return f(t); }); };
const write = (p, body, edit = null) => { p.set({ compose: { node: "A1", tip: ON.commit ?? T1, ...ON, body, edit } }); p.saveCompose(); };
const bodies = p => p.left().filter(d => !d.kind).map(d => { for (const k of ["scope", "commit", "subject", "path", "side", "line", "text"]) assert.equal(d[k], ON[k], k); return d.body; }), sent = (s, kind) => Object.entries(s.docs("review/")).filter(([k]) => k.split("/")[2] === kind).map(([, d]) => d.verdict ?? d.body);

test("this device's clock is behind what its reader submitted elsewhere: a draft gets the note though it is newer, and the same verdict pressed again, or the comment saved again, has none and is what counts", async t => {
  clock(t); const at = Date.now(), ahead = at + 3600e3, b1 = { "review/b1": { status: "submitted", count: 1, verdicts: 1, author: "u1", at: ahead, tips: {} } }, by = { node: "A1", author: "u1" };
  const v = { ...by, verdict: "approve", blocking: false, tips: { A1: T1 } }, c = { ...by, ...KINDS.line, tip: T1, key: "k", body: "Newer." };
  const { s, p } = await open({ seed: { ...b1, "review/b1/verdicts/A1": { ...v, verdict: "changes", at: ahead, sent: ahead, batch: "b1" }, [V]: { ...v, kind: "verdict", at }, [`review/b1/comments/c1-${ahead}`]: { ...c, body: "Older.", at: ahead, batch: "b1" }, [`${HOME}drafts/c1`]: { ...c, at } } });
  const noted = () => p.left().filter(d => p.withNewer(d).newer).map(d => d.id).sort(); assert.deepEqual(noted(), ["c1", "v-A1"]);
  p.setVerdict("A1", "approve", false); ON = KINDS.line; write(p, "Newer.", "c1"); await run(500); assert.deepEqual([noted(), p.left().length], [[], 2]);
  p.submit(); await run(3000); assert.deepEqual([p.left(), p.curOf("A1").verdict, p.S.subs.sort((a, b) => b.at - a.at)[0].body], [[], "approve", "Newer."]);
});

test("a submitted row whose time no later one can follow (2^53 + 1 is 2^53) hides no draft: the verdict and the comment saved after it are drafts, and are sent", async t => {
  clock(t);
  for (const huge of [2 ** 53, 1e17, 8.64e15, 8.64e15 - 1]) {
    const v = { node: "A1", author: "u1", verdict: "changes", blocking: false, tips: { A1: T1 }, at: huge, sent: 5, batch: "b1" }, c = { node: "A1", author: "u1", ...KINDS.line, tip: T1, key: "k" }; ON = KINDS.line;
    const { s, p } = await open({ seed: { "review/b1": { status: "submitted", count: 1, verdicts: 1, author: "u1", at: 5, tips: {} }, "review/b1/verdicts/A1": v, [`review/b1/comments/c1-${huge}`]: { ...c, body: "Sent.", at: huge, batch: "b1" }, [`${HOME}drafts/c1`]: { ...c, body: "Draft.", at: 7 } } });
    for (const round of [1, 2]) { p.setVerdict("A1", "approve", false); await run(500); p.setVerdict("A1", "changes", true); await run(500); p.setVerdict("A1", "approve", false); await run(500);
      if (round === 1) write(p, "Reworded.", "c1"); await run(500); assert.deepEqual([p.left().map(d => d.verdict ?? d.body).sort(), p.S.err], [round === 1 ? ["Reworded.", "approve"] : ["approve"], ""], `${huge}, round ${round}`);
      p.submit(); await run(3000); assert.deepEqual([p.left(), p.curOf("A1").verdict, p.curOf("A1").source], [[], "approve", "submitted"], `${huge}, round ${round}`); }
    assert.ok(sent(s, "comments").includes("Reworded."), String(huge));
  }
});

test("a verdict that was written twice (unavailable): its first attempt lands after the next verdict, which is written again and is what Submit sends", async t => {
  clock(t); const { s, p, db } = await open(); s.failAfter(1, "unavailable", "v-A1$", 5000); p.setVerdict("A1", "approve", false); await run(1500); p.setVerdict("A1", "changes", true); await run(500);
  assert.equal(p.own.waits(), false, "Submit does not wait for it"); await run(8000); assert.deepEqual([db(V).verdict, p.curOf("A1").verdict, p.S.err, s.log.map(w => w.data.verdict)], ["changes", "changes", "", ["approve", "changes", "approve", "changes"]]);
  p.submit(); await run(3000); assert.deepEqual(sent(s, "verdicts"), ["changes"]);
});

test("...it lands after the next verdict was submitted: no draft of it is left, also after a reload", async t => {
  clock(t); const o = await open(), { s, p, db } = o; s.failAfter(1, "unavailable", "v-A1$", 6000); p.setVerdict("A1", "approve", false); await run(1500); p.setVerdict("A1", "changes", false); await run(500); p.submit(); await run(9000);
  assert.deepEqual([db(V), p.curOf("A1").source, p.curOf("A1").verdict], [undefined, "submitted", "changes"]); assert.equal((await o.reload()).curOf("A1").source, "submitted");
});

test("a discard, and Submit's own delete, written twice: the first attempt lands after the next verdict, which is written again", async t => {
  clock(t);
  for (const how of ["clearVerdict", "submit"]) {
    const { s, p, db } = await open(); p.setVerdict("A1", "approve", false); await run(1500); s.failAfter(1, "unavailable", "v-A1$", 6000); p[how]("A1"); await run(1500);
    p.setVerdict("A1", "changes", false); await run(500); assert.equal(db(V).verdict, "changes", how); await run(9000); assert.deepEqual([db(V)?.verdict, p.curOf("A1").source, p.curOf("A1").verdict], ["changes", "draft", "changes"], how);
  }
});

test("a verdict that could not be saved may still land: pressing the one that shows writes it, although nothing seems to change, and it stands; without such a write nothing is written", async t => {
  clock(t);
  for (const code of ["timeout", "unavailable"]) {
    const { s, p, db } = await open(), verdicts = () => s.log.map(w => w.data.verdict); p.setVerdict("A1", "changes", false); await run(4000); p.setVerdict("A1", "changes", false); await run(500); assert.deepEqual(verdicts(), ["changes"], code);
    s.failAfter(1, code, "v-A1$", 9000); p.setVerdict("A1", "approve", false); if (code === "unavailable") { await run(100); s.failWrite(1, code, "v-A1$"); } await run(4000); assert.deepEqual([p.curOf("A1").verdict, /Could not save the verdict/.test(p.S.err)], ["changes", true], code);
    p.setVerdict("A1", "changes", false); await run(500); assert.deepEqual(verdicts(), ["changes", "changes"], code); await run(12000); assert.deepEqual([db(V).verdict, p.curOf("A1").verdict, verdicts()], ["changes", "changes", ["changes", "changes", "approve", "changes"]], code);
    if (code === "timeout") { p.setVerdict("A1", "changes", false); await run(500); assert.equal(s.log.length, 4, "it landed, so nothing is unknown any more"); }   // unavailable: there were two attempts, and one is still out
  }
});

test("...also when the device's clock stood still or was set back meanwhile: the two verdicts are not taken for one version", async t => {
  clock(t); const { s, p, db } = await open(); p.setVerdict("A1", "changes", false); await run(4000);
  s.failAfter(1, "timeout", "v-A1$", 9000); p.setVerdict("A1", "approve", false); await run(0); p.setVerdict("A1", "changes", false); await run(15000); assert.deepEqual([db(V).verdict, p.curOf("A1").verdict], ["changes", "changes"]); assert.equal(new Set(s.log.map(w => w.data.at)).size, 3);
});

// the next write of the doc whose DB call is `name` goes out late: ms later it lands, and its outcome is an error (a code), or nothing for 20 s and then the answer
const lateNext = (s, p, name, pattern, code, ms) => {
  if (code !== "no answer") return s.failAfter(1, code, pattern, ms);
  const h = p.DB(), was = h[name]; h[name] = async (...a) => { h[name] = was; const out = new Promise(r => setTimeout(r, ms)).then(() => was(...a)); await new Promise(r => setTimeout(r, 20000)); throw Object.assign(new Error("no answer"), { out }); };
};

test("a discard that is still out, a second one that works, then a new verdict (or tick): when the first lands, the new one is written again", async t => {
  clock(t);
  for (const lag of [0, 300]) for (const code of ["timeout", "internal", "no answer"]) {
    const at = code + ", lag " + lag, { s, p, db } = await open({ snapshotLag: lag }), id = p.fileMark("A1", "f"), first = code === "no answer" ? 21000 : 2000;
    p.setVerdict("A1", "changes", false); await run(4000); lateNext(s, p, "dropDraft", "v-A1$", code, first + 10000); p.clearVerdict("A1"); await run(first); assert.notEqual(p.S.err, "", at); p.clearVerdict("A1"); await run(1500);
    assert.deepEqual([db(V), p.own.waits(), p.S.err], [undefined, false, ""], at); p.setVerdict("A1", "comment", false); await run(1500); assert.equal(p.curOf("A1").verdict, "comment", at); await run(20000); assert.deepEqual([db(V)?.verdict, p.curOf("A1")?.verdict, p.own.waits()], ["comment", "comment", false], at);
    const tick = () => p.toggleMark("A1", "f"), on = () => [!!p.markNow(id), Object.keys(s.docs(HOME + "marks/")).length];
    tick(); await run(4000); lateNext(s, p, "putMark", "marks/", code, first + 10000); tick(); await run(first); tick(); await run(1500); tick(); await run(1500); assert.deepEqual(on(), [true, 1], at); await run(20000); assert.deepEqual(on(), [true, 1], at);
  }
});

test("...the same with Submit's delete as one of the two", async t => {
  clock(t);
  for (const lag of [0, 300]) for (const code of ["timeout", "internal", "no answer"]) for (const how of ["the discard is out, Submit's delete works", "both are out", "Submit's delete is out, a verdict is set and discarded"]) {
    const at = [how, code, "lag " + lag].join(", "), { s, p, db } = await open({ snapshotLag: lag }), first = code === "no answer" ? 21000 : 2000, late = ms => lateNext(s, p, "dropDraft", "v-A1$", code, first + ms); p.setVerdict("A1", "changes", false); await run(4000);
    if (how.startsWith("Submit")) { late(10000); p.submit(); await run(first); p.setVerdict("A1", "approve", false); await run(1500); p.clearVerdict("A1"); await run(1500); }
    else { late(10000); p.clearVerdict("A1"); await run(first); if (how === "both are out") late(4000); p.submit(); await run(first); }
    p.setVerdict("A1", "comment", false); await run(1500); assert.equal(p.curOf("A1").verdict, "comment", at); await run(40000); assert.deepEqual([db(V)?.verdict, p.curOf("A1").source, p.curOf("A1").verdict, p.own.waits()], ["comment", "draft", "comment", false], at);
  }
});

each("two wordings of a comment never have the same `at`, a failed one included: an edit of a draft from a device whose clock is ahead, and a new comment while the clock stands still", async t => {
  clock(t);
  for (const edit of [true, false]) {
    const { s, p } = await open(); if (edit) { s.put(HOME + "drafts/c1", { node: "A1", tip: ON.commit ?? T1, ...ON, key: "k", body: "One.", author: "u1", at: Date.now() + 60000 }); await run(500); }
    s.failAfter(1, "internal", "drafts/", 6000); write(p, "Two.", edit ? "c1" : null); await run(edit ? 1500 : 0); assert.match(p.S.err, /Could not save the draft/); write(p, "Three.", edit ? "c1" : null); await run(15000);
    assert.deepEqual([bodies(p), Object.values(s.docs(HOME + "drafts/")).map(d => d.body)], [["Three."], ["Three."]], "edit " + edit); p.submit(); await run(3000); assert.deepEqual(sent(s, "comments"), ["Three."]);
  }
});

test("a verdict set where a later-timed one of the same reviewer is known gets a later time still, so a slow clock never makes the new draft look older", async t => {
  clock(t); const ahead = Date.now() + 60000, { p, db } = await open({ seed: { "review/b1/verdicts/A1": { node: "A1", verdict: "changes", blocking: false, tips: { A1: T1 }, author: "u1", at: ahead, batch: "b1", sent: ahead }, "review/b1": { status: "submitted", count: 0, verdicts: 1, at: ahead } } });
  p.setVerdict("A1", "approve", false); await run(500); assert.ok(db(V).at > ahead);
});

// another tab's writes: s.put and s.remove
const byOther = (verdict, at) => ({ kind: "verdict", node: "A1", verdict, blocking: verdict === "changes", tips: { A1: T1 }, author: "u1", at });
const noAnswer = p => { const h = p.DB(), { dropDraft } = h; h.dropDraft = async () => { h.dropDraft = dropDraft; await new Promise(r => setTimeout(r, 20000)); throw Object.assign(new Error("no answer"), { out: new Promise(() => {}) }); }; };

test("a delete in doubt, the next verdict, and then another tab replaces that one and submits or discards its own: nothing is brought back", async t => {
  clock(t);
  for (const how of ["submit", "clearVerdict"]) for (const doubt of ["error", "no answer"]) for (const end of ["submits", "discards"]) for (const gap of [4000, 1000]) {   // 1000: this tab's own verdict is still believed over a snapshot (ACK_MS)
    const at = [how, doubt, end, gap].join(", "), { s, p, db } = await open(); p.setVerdict("A1", "comment", false); await run(4000); if (doubt === "error") s.failWrite(1, "timeout", "v-A1$"); else noAnswer(p); p[how]("A1"); await run(21000);
    p.setVerdict("A1", "approve", false); await run(gap); assert.equal(db(V).verdict, "approve", at); const other = byOther("changes", Date.now()); s.put(V, other); await run(gap); if (gap > 3000) assert.deepEqual([p.curOf("A1").source, p.curOf("A1").verdict], ["draft", "changes"], at);
    if (end === "submits") { const { kind, ...sent } = other; s.put("review/zz/verdicts/A1", { ...sent, batch: "zz", sent: Date.now() }); s.put("review/zz", { status: "submitted", count: 0, verdicts: 1, author: "u1", at: Date.now(), tips: {} }); await run(500); } s.remove(V); const n = s.log.length; await run(10000);
    assert.deepEqual([db(V), s.log.length, p.left().length], [undefined, n, 0], at); if (end === "submits") assert.deepEqual([p.curOf("A1").source, p.curOf("A1").verdict], ["submitted", "changes"], at);
  }
});

test("...a verdict in doubt is known by its time: when it lands over another tab's, this tab's last click is written over it, not left at the old one", async t => {
  clock(t);
  for (const code of ["timeout", "unavailable"]) {
    const { s, p, db } = await open(); s.failAfter(1, code, "v-A1$", 15000); p.setVerdict("A1", "approve", false); await run(4000); p.setVerdict("A1", "changes", false); await run(4000); s.put(V, byOther("comment", Date.now())); await run(4000); assert.equal(p.curOf("A1").verdict, "comment", code);
    const n = s.log.length; await run(12000); assert.deepEqual([db(V).verdict, p.curOf("A1").verdict, s.log.slice(n).map(w => w.data.verdict)], ["changes", "changes", ["approve", "changes"]], code);
  }
});

test("...accepted: another tab discards the new verdict itself, which looks like the late delete: it comes back, once", async t => {
  clock(t); const { s, p, db } = await open(); p.setVerdict("A1", "comment", false); await run(4000); s.failWrite(1, "timeout", "v-A1$"); p.clearVerdict("A1"); await run(4000); p.setVerdict("A1", "approve", false); await run(4000);
  s.remove(V); await run(8000); assert.equal(db(V).verdict, "approve"); s.remove(V); await run(8000); assert.deepEqual([db(V), p.left().length], [undefined, 0]);
});

test("...the draft to remove was another tab's, and shows again before the delete lands: that is no new row, and the verdict set since is written again", async t => {
  clock(t); const { s, p, db } = await open(); s.put(V, byOther("comment", 5)); await run(500); s.failAfter(1, "timeout", "v-A1$", 9000); p.clearVerdict("A1"); await run(4000); assert.equal(db(V).verdict, "comment"); p.setVerdict("A1", "approve", false); await run(9000);
  assert.deepEqual([db(V)?.verdict, p.curOf("A1")?.verdict, s.log.map(w => w.op)], ["approve", "approve", ["set", "delete", "set"]]);
});

each("a comment draft whose save or edit was written twice: the first attempt lands after a later wording, which is written again and is what Submit sends", async t => {
  clock(t);
  for (const lag of [0, 300]) for (const first of ["save", "edit"]) {
    const { s, p } = await open({ snapshotLag: lag }), at = first + ", lag " + lag; if (first === "edit") { write(p, "Zero."); await run(1500); }
    s.failAfter(1, "unavailable", "drafts/", 6000); write(p, "One.", p.left()[0]?.id ?? null); await run(1500); assert.deepEqual(bodies(p), ["One."], at); write(p, "Two.", p.left()[0].id); await run(1500); assert.deepEqual(bodies(p), ["Two."], at);
    await run(9000); assert.deepEqual([bodies(p), Object.values(s.docs(HOME + "drafts/")).map(d => d.body), p.S.err, p.own.waits()], [["Two."], ["Two."], "", false], at); p.submit(); await run(5000); assert.deepEqual([sent(s, "comments"), p.left().length], [["Two."], 0], at);
  }
});

each("...it lands after the draft was deleted, or after its later wording was submitted: the draft does not come back, also after a reload", async t => {
  clock(t);
  for (const end of ["deleted", "submitted"]) {
    const o = await open(), { s, p } = o; s.failAfter(1, "unavailable", "drafts/", 8000); write(p, "One."); await run(1500); const { id } = p.left()[0];
    if (end === "deleted") p.inTurn(id, () => p.track(p.DB().dropDraft(id, p.unsure(id, null)), id, null)); else { write(p, "Two.", id); await run(1500); p.submit(); } await run(12000);
    assert.deepEqual([Object.keys(s.docs(HOME + "drafts/")), bodies(p), bodies(await o.reload())], [[], [], []], end); assert.deepEqual(sent(s, "comments"), end === "deleted" ? [] : ["Two."]);
  }
});

each("a comment's delete that ended in an error lands after the comment was reworded: it is written again, also when a snapshot has the new words before their answer", async t => {
  clock(t);
  for (const lag of [0, 300]) {
    const { s, p } = await open({ snapshotLag: lag }); write(p, "One."); await run(4000); const { id } = p.left()[0]; s.failAfter(1, "timeout", "drafts/", 9000); p.inTurn(id, () => p.track(p.DB().dropDraft(id, p.unsure(id, null)), id, null)).catch(() => {}); await run(1500); assert.deepEqual(bodies(p), ["One."]);
    write(p, "Two.", id); await run(1500); assert.deepEqual(bodies(p), ["Two."]); await run(12000); assert.deepEqual([bodies(p), Object.values(s.docs(HOME + "drafts/")).map(d => d.body)], [["Two."], ["Two."]], "lag " + lag);
  }
});

each("a comment's save that ended in an error, once or in both attempts, lands after the same comment was saved with other words: the later words stand", async t => {
  clock(t);
  for (const code of ["timeout", "unavailable"]) {
    const { s, p } = await open(); s.failAfter(1, code, "drafts/", 9000); write(p, "One."); if (code === "unavailable") { await run(100); s.failAfter(1, code, "drafts/", 5000); } await run(1500); assert.match(p.S.err, /Could not save the draft/, code);
    write(p, "Two."); await run(12000); assert.deepEqual([bodies(p), Object.values(s.docs(HOME + "drafts/")).map(d => d.body), p.S.err], [["Two."], ["Two."], ""], code);
  }
});

each("the first attempt lands while the next wording is being saved: the last wording asked for is what stands", async t => {
  clock(t); const { s, p } = await open(); s.failAfter(1, "unavailable", "drafts/", 4000); write(p, "One."); await run(1500); const { id } = p.left()[0]; write(p, "Two.", id); await run(1000);
  s.slow("drafts/", 3000); write(p, "Three.", id); await run(20000); assert.deepEqual([bodies(p), Object.values(s.docs(HOME + "drafts/")).map(d => d.body)], [["Three."], ["Three."]]);
});

each("...and while the page writes the last wording again, and is told to wait: a wording saved in between is made after it", async t => {
  clock(t); const { s, p } = await open(); s.failAfter(1, "unavailable", "drafts/", 6000); write(p, "One."); await run(1500); const { id } = p.left()[0]; write(p, "Two.", id); await run(1000);
  s.failWrite(1, "resource_exhausted", "drafts/"); await run(3550); write(p, "Three.", id); await run(9000); assert.deepEqual(s.log.map(w => w.data.body), ["One.", "Two.", "One.", "Two.", "Three."]); assert.deepEqual(bodies(p), ["Three."]);
});

// Two pages' worth of trouble on one draft: its edit box is open here when the draft goes (n1 saved, then this happens to it, then Save is pressed).
const GONE = "Your text is still here: Save draft keeps it as ", kept = s => Object.values(s.docs(HOME + "drafts/")).map(d => d.body);
const editing = async opts => { const o = await open(opts); write(o.p, "One."); await run(4000); const { id } = o.p.left()[0]; return { ...o, id, save: async (body = "Two.") => { if (!o.p.S.compose) write(o.p, body, id); else o.p.saveCompose(); await run(500); } }; };

test("the edit of a draft that is gone: refused once, then the box is a new comment, which says why, and the next Save stores the text", async t => {
  clock(t);
  for (const refusalLag of [0, 300]) for (const how of ["deleted", "submitted"]) {
    const { s, p, id, save } = await editing({ refusalLag }), d = s.docs(HOME + "drafts/")[`${HOME}drafts/${id}`], at = `${how}, refusalLag ${refusalLag}`;
    if (how === "submitted") { s.put(`review/bx/comments/${id}-${d.at}`, { ...d, batch: "bx" }); s.put("review/bx", { status: "submitted", count: 1, verdicts: 0, author: "u1", at: Date.now(), tips: {} }); await run(100); }
    s.remove(`${HOME}drafts/${id}`); await run(100); await save();
    assert.deepEqual([p.S.compose?.edit, p.S.compose?.body, p.S.err], [null, "Two.", `This draft was ${how}. ${GONE}${how === "deleted" ? "a new one." : "a second comment."}`], at);
    await save(); assert.deepEqual([p.S.compose, p.S.err, kept(s), Object.keys(s.docs(HOME + "drafts/"))[0].endsWith(id)], [null, "", ["Two."], false], at); p.submit(); await run(3000); assert.deepEqual(sent(s, "comments").sort(), how === "deleted" ? ["Two."] : ["One.", "Two."], at);
  }
});

test("...and the draft that is said to be gone is not shown and not sent, also right after its own save", async t => {
  clock(t); const { s, p } = await open(); write(p, "One."); await run(200); const { id } = p.left()[0]; s.remove(`${HOME}drafts/${id}`);
  await run(300); write(p, "Two.", id); await run(300); assert.match(p.S.err, /^This draft was deleted\./); assert.deepEqual([bodies(p), p.S.compose.body], [[], "Two."]);
  p.submit(); await run(3000); assert.deepEqual([sent(s, "comments"), bodies(p)], [[], []]);
});

test("...a submitted batch that could not be read may hold it: then it says both", async t => {
  clock(t); const { s, p, id, save } = await editing({ hangRead: "^review/bx/comments" }); s.put("review/bx", { status: "submitted", count: 1, verdicts: 0, author: "u1", at: 5, tips: {} }); s.remove(`${HOME}drafts/${id}`); await run(12000); await save();
  assert.equal(p.S.err, `This draft was deleted or submitted. ${GONE}a new one.`);
});

test("...an edit that is refused while the draft is there, or while the list is from the cache, stays an edit", async t => {
  clock(t);
  for (const cache of [false, true]) { const { s, p, id, save } = await editing(); if (cache) { s.remove(`${HOME}drafts/${id}`); s.cacheOnly("drafts$"); } else s.failWrite(1, "invalid_argument", "drafts/"); await save(); assert.deepEqual([p.S.compose?.edit, /^Could not save the draft/.test(p.S.err)], [id, true], "cache " + cache); }
});

test("...an edit of this page that is still out (on a service that does not say so) may be in the end: the box stays an edit until that one is answered", async t => {
  clock(t); const { s, p, id, save } = await editing({ noPending: true }); lateNext(s, p, "editDraft", null, "no answer", 30000); await save(); await run(20000); assert.match(p.S.err, /^No answer yet/); s.remove(`${HOME}drafts/${id}`); await run(100);
  await save(); assert.deepEqual([p.S.compose?.edit, /^Could not save the draft/.test(p.S.err)], [id, true]); await run(12000); await save(); assert.deepEqual([p.S.compose?.edit, /^This draft was deleted/.test(p.S.err)], [null, true]);
});

test("...a delete of this page that lands late, and an edit without an answer (a random run found it): the text is saved in the end", async t => {
  clock(t); const { s, p, id, save } = await editing(); s.failAfter(1, "timeout", "drafts/", 900); p.inTurn(id, () => p.track(p.DB().dropDraft(id, p.unsure(id, null)), id, null)).catch(() => {}); await run(600); s.failAfter(1, "timeout", "drafts/", 20000); await save(); await run(4000);
  assert.deepEqual([p.S.compose?.edit, kept(s)], [id, []], "the draft is gone, and nothing has refused the edit yet"); await save(); assert.match(p.S.err, /^This draft was deleted\./); await save(); await run(25000); assert.deepEqual([kept(s), p.S.compose, p.own.waits()], [["Two."], null, false]);
});

test("a viewed tick that was written twice, or that got no answer: it lands after the tick was taken off, and is taken off again", async t => {
  clock(t);
  for (const [code, ms] of [["unavailable", 6000], ["timeout", 6000]]) {
    const { s, p } = await open(), id = p.fileMark("A1", "f"); s.failAfter(1, code, "marks/", ms); p.toggleMark("A1", "f"); await run(1500); if (code === "timeout") { p.toggleMark("A1", "f"); await run(1000); } p.toggleMark("A1", "f"); await run(1000);
    assert.equal(p.markNow(id) ?? null, null, code); await run(9000); assert.deepEqual([p.markNow(id) ?? null, s.docs(HOME + "marks/")], [null, {}], code);
  }
});

test("...the same for a tick nobody answered for 20 s", async t => {
  clock(t); const { s, p } = await open(), id = p.fileMark("A1", "f"); let ms = 25000; const { putMark } = p.DB(); p.DB().putMark = async (...a) => { const out = new Promise(r => setTimeout(r, ms)).then(() => putMark(...a)); if (ms) { await new Promise(r => setTimeout(r, 20000)); throw Object.assign(new Error("no answer"), { out }); } return out; };
  p.toggleMark("A1", "f"); await run(20500); assert.match(p.S.err, /no answer/); ms = 0; p.toggleMark("A1", "f"); await run(500); p.toggleMark("A1", "f"); await run(500); assert.deepEqual(s.log.map(w => w.op), ["set", "delete"]); await run(8000);
  assert.deepEqual([s.log.map(w => w.op), p.markNow(id) ?? null], [["set", "delete", "set", "delete"], null]);
});

test("Submit's rows and marker: a first attempt that lands late writes the same doc again, so nothing changes", async t => {
  clock(t);
  for (const what of ["comments/", "verdicts/", "^review/[^/]+$"]) {
    const { s, p } = await open(); write(p, "One."); await run(1500); p.setVerdict("A1", "approve", false); await run(1500); s.failAfter(1, "unavailable", what, 6000); p.submit(); await run(3000); const docs = s.docs("review/"); assert.equal(p.left().length, 0, what);
    p.setVerdict("A1", "changes", false); await run(500); p.submit(); await run(3000); await run(9000); const now = s.docs("review/"); for (const k in docs) assert.deepEqual(now[k], docs[k], what); assert.deepEqual([Object.keys(now).length, p.curOf("A1").verdict, p.curOf("A1").source, p.left().length], [5, "changes", "submitted", 0], what);
  }
});
