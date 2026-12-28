// What Submit sends is what the reviewer did, however slow or late the db is. The reviewer makes two actions in a row through the page (every ordered pair of
// add / edit / edit the same draft again / edit it back to what it was / delete / delete the draft last touched / cancel, which with the Save inside add and edit covers save and cancel while a
// save runs) and presses Submit at a few moments; once the batch has landed, the comments it holds must be exactly the drafts the reviewer had made by the click
// (and those the page showed at the click). If the page refuses the click, it is tried again once the db is quiet. The pairs are generated, not picked.
// A second kind of action is another tab: it rewords or deletes the draft the reviewer last touched, straight in the db. The page cannot know until a snapshot says so,
// so for those pairs Submit is pressed late, after the lag and after an acknowledgement's life (3 s): then the page must show, and Submit send, what the db holds.
// The same for the node's verdict (the second kind of draft): set, change, tick Blocking, discard the draft, confirm a stale verdict again, mixed with the comment actions; another tab
// submits a verdict, or writes the reviewer's verdict draft, at any moment. The node starts with a stale submitted approval. Whatever the order: the verdict Submit sends is the one the
// reviewer had made at the click, and when it is quiet the page shows what the db says (the reviewer's draft, else the newest submitted batch's verdict), counts the drafts the db holds, and
// shows the same after a reload (no verdict is lost).
// The same for the read marks (tick a file, mark the node; each click toggles), in pairs, with another tab toggling the tick, and next to a comment and a verdict: when it is quiet the page and the
// db have what was clicked last, and Submit is as it would be without them.
// Three stub modes (dbstub.js): fixed write latency, seeded random latency, and "ack before snapshot" (a write is answered, its snapshot comes later and may
// be older than what the page already knows). Several browsers share the jobs.
// Two devices whose clocks differ take three steps (set, draft, submit, and a Submit whose marker is refused, slow, or loses its answer, and that is pressed again); no doc of a batch is ever written again with other data.
// And a sent draft left behind by a lost delete, its batch behind more than BATCHES newer ones: it is never offered for Submit again.
// Time in the page is the test's own (clock.js), so a busy machine makes a run slower, and changes nothing in it.
// node sequences.js PAGE.html     Exits 1, saying which pair, mode and moment failed.
const assert = require("node:assert/strict"), { launch } = require("./cdp"), clock = require("./clock"), fx = require("./commentfx");
const { BATCHES, sidesOf, fileMark } = require("./load.js").load(["BATCHES", "sidesOf", "fileMark"], ...["line", "verdict", "mark", "db"].map(f => `AntiqueSteps/js/${f}.js`));
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: sequences.js PAGE.html"); process.exit(2); }
const q = JSON.stringify;
const WORKERS = 4, LATE = 3700;
// per mode: the stub's options, how its writes are slowed (run in the page), the ms between the two actions, and when Submit is pressed (ms after the first action).
// In "ack before snapshot" the first write's snapshot (older than the second action) arrives `gap` ms before the second's: Submit at its middle is in that window.
const MODES = {
  "fixed latency": { opts: {}, setup: `__db.slow(".", 100)`, gap: 60, moments: [90, 200] },
  "random latency": { opts: {}, setup: `__db.jitter(7, 100)`, gap: 60, moments: [110], noOther: true, writesFirst: true },   // (random latency: only the pairs that start with a write, to keep the run short)
  "ack before snapshot": { opts: { snapshotLag: 300 }, setup: `__db.slow(".", 50)`, gap: 200, moments: [230, 450] },
};
const typeSave = t => `(e => { e.value = ${q(t)}; e.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".composer .save").click(); return true; })(document.querySelector(".composer textarea"))`;
const card = body => `[...document.querySelectorAll(".cmt.draft")].find(c => c.querySelector("p").textContent === ${q(body)})`;
const edit = (body, to) => `(c => { if (!c || document.querySelector(".composer")) return false; c.querySelector(".edit").click(); return !!document.querySelector(".composer textarea") && ${typeSave(to)}; })(${card(body)})`;
const other = (body, act) => `(e => { if (!e) return false; ${act}; return true; })(Object.entries(__db.docs("data/users/u1/lists/drafts/")).find(([p, d]) => d.body === ${q(body)}))`;
const del = body => `(c => c ? (c.querySelector(".del").click(), true) : false)(${card(body)})`;
// An action given the model {bodies, touched, before} (`before`: the text the last touched draft had before its last edit) and a number k for new texts: null (it cannot be done now), or {js, to}: what to run in the page (it answers whether the
// page took it) and the model after. `touched` is the draft last added or edited, `keep` the first draft, `other` the second.
const ACTIONS = {
  add: (m, k) => ({ js: `(r => { if (document.querySelector(".composer")) return false; r.querySelector("button.add").click(); return ${typeSave("N" + k)}; })(${fx.row("a", 2)})`,
    to: { bodies: [...m.bodies, "N" + k], touched: "N" + k, before: null } }),
  "add on the node": (m, k) => ({ js: `(() => { if (document.querySelector(".composer")) return false; document.getElementById("w-A1").click(); return ${typeSave("W" + k)}; })()`, to: { bodies: [...m.bodies, "W" + k], touched: "W" + k, before: null } }),
  edit: (m, k) => m.bodies.includes("keep") && { js: edit("keep", "E" + k), to: { bodies: m.bodies.map(b => b === "keep" ? "E" + k : b), touched: "E" + k, before: "keep" } },
  "edit again": (m, k) => m.touched && m.bodies.includes(m.touched) && { js: edit(m.touched, "T" + k), to: { bodies: m.bodies.map(b => b === m.touched ? "T" + k : b), touched: "T" + k, before: m.touched } },
  // the same draft set back to the text it had before (what a reviewer does after trying another wording), so an older list can agree with the write by chance
  "edit back": m => m.touched && m.before && m.bodies.includes(m.touched) && { js: edit(m.touched, m.before), to: { bodies: m.bodies.map(b => b === m.touched ? m.before : b), touched: m.before, before: m.touched } },
  delete: m => m.bodies.includes("other") && { js: del("other"), to: { ...m, bodies: m.bodies.filter(b => b !== "other") } },
  "delete the last touched": m => m.touched && m.bodies.includes(m.touched) && { js: del(m.touched), to: { bodies: m.bodies.filter(b => b !== m.touched), touched: null, before: null } },
  // another tab, on the draft last touched here (only once its write is in the db: the answer of its `js` says whether it was; a run where it was not fails, below)
  "other tab rewords it": (m, k) => m.touched && m.bodies.includes(m.touched) && { ext: true, js: other(m.touched, `__db.put(e[0], { ...e[1], body: "X${k}", at: e[1].at + 1 })`), to: { bodies: m.bodies.map(b => b === m.touched ? "X" + k : b), touched: "X" + k, before: m.touched } },
  "other tab deletes it": m => m.touched && m.bodies.includes(m.touched) && { ext: true, js: other(m.touched, `__db.remove(e[0])`), to: { bodies: m.bodies.filter(b => b !== m.touched), touched: null, before: null } },
  cancel: m => ({ js: `(c => { c?.click(); return false; })(document.querySelector(".composer .cancel"))`, to: m }),   // while a save runs the page must not drop the edit
};
// The verdict (of node A1) as the model has it: m.v is the reviewer's draft {verdict, blocking} or null, m.sub the submitted one {verdict, blocking, stale}. The page shows m.v, else m.sub.
const shownV = m => m.v ?? m.sub;
const vpress = v => `(() => { const e = document.getElementById("err"), b = document.querySelector('.vbtns button[data-v="${v}"]'); if (!b || b.disabled) return false; e.textContent = ""; b.click(); return !/^A submit is running/.test(e.textContent); })()`;
const vclick = id => `(() => { const e = document.getElementById("err"), b = document.getElementById(${q(id)}); if (!b || b.disabled || b.hidden) return false; e.textContent = ""; b.click(); return !/^A submit is running/.test(e.textContent); })()`;
// pressing a verdict: nothing changes if it is the one shown and it is not stale; else a draft (blocking stays as it was, but never on approve)
const setV = (m, verdict) => { const c = shownV(m), blocking = verdict !== "approve" && c.blocking; return c.verdict === verdict && c.blocking === blocking && !c.stale ? m : { ...m, v: { verdict, blocking } }; };
const NEXT = { approve: "changes", changes: "comment", comment: "approve" };
const VACTIONS = {
  "set verdict": m => ({ js: vpress("changes"), to: setV(m, "changes") }),
  "change verdict": m => ({ js: vpress(NEXT[shownV(m).verdict]), to: setV(m, NEXT[shownV(m).verdict]) }),
  // so that "set, then press approve" goes there and back: from a fresh approval the second click must undo the first, even while its write is out
  "press approve": m => ({ js: vpress("approve"), to: setV(m, "approve") }),
  "tick blocking": m => shownV(m).verdict !== "approve" && { js: `(() => { const e = document.getElementById("err"), b = document.getElementById("vblock"); if (!b || b.disabled) return false; e.textContent = ""; b.click(); return !/^A submit is running/.test(e.textContent); })()`, to: { ...m, v: { verdict: shownV(m).verdict, blocking: !shownV(m).blocking } } },
  "discard verdict draft": m => m.v && { js: vclick("vclear"), to: { ...m, v: null } },
  "confirm again": m => !m.v && m.sub.stale && { js: vclick("vconfirm"), to: { ...m, v: { verdict: m.sub.verdict, blocking: m.sub.blocking } } },
  // another tab: submits a verdict (a newer batch, on the current tips), or writes the reviewer's own verdict draft
  "other tab submits a verdict": m => ({ ext: true, js: `(() => { __db.put("review/bt/verdicts/A1", { node: "A1", verdict: "comment", blocking: true, tips: { A1: ${q(TIP)} }, author: "u2", at: 50, batch: "bt", sent: 60 }); __db.put("review/bt", { status: "submitted", count: 0, verdicts: 1, at: 60, author: "u2" }); return true; })()`, to: { ...m, sub: { verdict: "comment", blocking: true, stale: false } } }),
  "other tab drafts a verdict": m => ({ ext: true, js: `(() => { __db.put("data/users/u1/lists/drafts/v-A1", { kind: "verdict", node: "A1", verdict: "changes", blocking: false, tips: { A1: ${q(TIP)} }, author: "u1", at: ${Date.now() + 1e6} }); return true; })()`, to: { ...m, v: { verdict: "changes", blocking: false } } }),
};
// The read marks of A1 as the model has them: m.mk is {file, node}, whether README.md is ticked and the node marked. MK is the page's state and MKDB the db's, as [file, node].
const FILE = "README.md", MARKS = "data/users/u1/lists/marks/", TICK = `[...document.querySelectorAll(".viewed input")].find(i => i.dataset.path === "${FILE}")`, MP = MARKS + fileMark("A1", FILE);
const MK = `[${TICK}.checked, document.getElementById("readnode").getAttribute("aria-pressed") === "true"]`, MKDB = `(d => [${q(MP)} in d, "${MARKS}n_A1" in d])(__db.docs("data/"))`;
let SIDE;   // README.md's blobs in A1's diff, from the page
const toggle = (m, k) => ({ ...m, mk: { ...m.mk, [k]: !m.mk[k] } });
const MACTIONS = {
  "tick a file": m => ({ js: `(e => { e.click(); return !e.disabled; })(${TICK})`, to: toggle(m, "file") }),
  "mark the node": m => ({ js: `(e => { e.click(); return !e.disabled; })(document.getElementById("readnode"))`, to: toggle(m, "node") }),
  "other tab toggles the tick": m => ({ ext: true, js: `(() => { ${m.mk.file ? `__db.remove(${q(MP)})` : `__db.put(${q(MP)}, ${q({ node: "A1", path: FILE, ...SIDE, at: 9 })})`}; return true; })()`, to: toggle(m, "file") }),
};
const isExt = n => /^other tab/.test(n);
// another tab acts second, after a write that makes or changes the draft it acts on
const WIDE = "add on the node", WRITES = [WIDE, "add", "edit", "edit again", "edit back"], VWRITES = ["set verdict", "change verdict", "tick blocking", "confirm again"];
const CN = Object.keys(ACTIONS).filter(a => !isExt(a) && a !== WIDE), CEXT = Object.keys(ACTIONS).filter(isExt), VN = Object.keys(VACTIONS).filter(a => !isExt(a)), VEXT = Object.keys(VACTIONS).filter(isExt), MIX = ["add", "edit", "delete"];
const MN = Object.keys(MACTIONS).filter(a => !isExt(a)), MEXT = Object.keys(MACTIONS).filter(isExt), BESIDE = ["add", "set verdict"];
const ALL = { ...ACTIONS, ...VACTIONS, ...MACTIONS };
// every ordered pair of comment actions, of verdict actions, and of a comment action with a verdict action (some of each, both orders: the comment ones that can stand next to a verdict)
const PAIRS = [...CN.flatMap(a => [...CN, ...(WRITES.includes(a) ? CEXT : [])].map(b => [a, b])), ...VN.flatMap(a => [...VN, ...(VWRITES.includes(a) ? VEXT : [])].map(b => [a, b])),
  ...MIX.flatMap(a => VN.map(b => [a, b])), ...VN.flatMap(a => MIX.map(b => [a, b])),
  // a comment on the whole node goes the way of a line's: a few pairs, not all
  ...["add", "edit again", "delete the last touched", "set verdict", ...CEXT].map(b => [WIDE, b]), ...["add", "delete", "set verdict"].map(a => [a, WIDE]),
  ...MN.flatMap(a => [...MN, ...MEXT, ...BESIDE].map(b => [a, b])), ...BESIDE.flatMap(a => MN.map(b => [a, b]))];
const sorted = l => [...l].sort();
// the actions that always leave a draft, so they also run with no submitted verdict at all (`bare`): there a gap after Submit would read 'No verdict yet.'
const SETS = ["set verdict", "change verdict", "press approve"];
// in the page: the pressed verdict button and Blocking; the db's truth (the draft, else the newest submitted verdict of A1) and how many drafts it holds
const PV = `(() => { const v = document.getElementById("verdict"), p = v && [...v.querySelectorAll(".vbtns button")].find(x => x.getAttribute("aria-pressed") === "true"); return p ? [p.dataset.v, v.querySelector("#vblock").checked] : null; })()`;
const TRUTH = `(() => { const d = __db.docs(""), draft = d["data/users/u1/lists/drafts/v-A1"], rows = Object.entries(d).filter(([p]) => /^review\\/[^/]+\\/verdicts\\/A1$/.test(p) && d[p.replace(/\\/verdicts.*/, "")]?.status === "submitted").map(([, r]) => r).sort((a, b) => b.sent - a.sent || b.at - a.at), cur = draft || rows[0] || null;
  return { cur: cur && [cur.verdict, cur.blocking], drafts: ["comment", "verdict"].map(k => [Object.entries(d).filter(([p, r]) => p.startsWith("data/users/u1/lists/drafts/") && (r.kind ?? "comment") === k).length, k]).filter(([n]) => n).map(([n, k]) => n + " " + k + (n > 1 ? "s" : "")).join(", ") }; })()`;
let TIP;   // A1's tip (the node's, from the page)

(async () => {
  const probe = await launch();   // where the first added and the first removed line are, for the two drafts every run starts with
  await probe.open(page, 1366);
  const at = k => probe.ev(`(r => ({ path: r.dataset.path, line: +r.dataset.line, text: r.querySelector("pre").textContent, tip: document.querySelector("#A1-all").dataset.tip, side: r.dataset.side }))(${fx.row(k, 0)})`);
  const [pa, pd] = [await at("a"), await at("d")];
  TIP = pa.tip;
  const A1 = await probe.ev(`JSON.parse(document.getElementById("data").textContent).nodes.find(n => n.id === "A1")`); SIDE = sidesOf(A1.diff, A1.generated)[FILE];
  await probe.close();
  const row = (id, body, w, n) => ({ [`data/users/u1/lists/drafts/${id}`]: { node: "A1", commit: null, tip: w.tip, path: w.path, side: w.side, line: w.line, text: w.text, key: JSON.stringify([w.tip, w.path, w.side, w.line, w.text]), body, author: "u1", at: n } });
  // and a stale submitted approval of A1, set on an older tip, by someone else (the node's verdict starts as that)
  const seed = { ...row("d1", "keep", pa, 1), ...row("d2", "other", pd, 2), "review/s0/verdicts/A1": { node: "A1", verdict: "approve", blocking: false, tips: { A1: "0".repeat(40) }, author: "u2", at: 1, batch: "s0", sent: 1 }, "review/s0": { status: "submitted", count: 0, verdicts: 1, at: 1, author: "u2" } };
  // the verdict pairs also run from a fresh draft of this reviewer's own (an approval on the current tip), so a click is judged against a verdict that is already acknowledged: "change, then change back"
  const vdraft = { "data/users/u1/lists/drafts/v-A1": { kind: "verdict", node: "A1", verdict: "approve", blocking: false, tips: { A1: TIP }, author: "u1", at: 3 } };

  // the other-tab pairs also run with ONE draft in the db (a second draft's snapshots used to hide a stale acknowledgement)
const jobs = Object.entries(MODES).flatMap(([mode, m]) => PAIRS.filter(pair => !(m.noOther && isExt(pair[1])) && !(m.writesFirst && ![...WRITES, ...VWRITES, ...MN].includes(pair[0]))).flatMap(pair => (isExt(pair[1]) ? [LATE] : m.moments).flatMap(T => [{ mode, pair, T }, ...(isExt(pair[1]) ? [{ mode, pair, T, single: true }] : []), ...(pair.every(n => VN.includes(n)) ? [{ mode, pair, T, fresh: true }] : []), ...(pair.every(n => SETS.includes(n)) ? [{ mode, pair, T, fresh: true, bare: true }] : [])])));
  // every run of three steps across two devices, each 60s ahead or behind (a Submit with no draft is no step, so those runs are left out)
  const STEPS = ["I set", "I submit", "other tab drafts", "other tab submits"];
  // The marker's write goes wrong, and Submit is pressed again: it is refused; it is slow; it lands and its answer is an error; it lands only after the error, when the list read back did not have it. Where the page
  // has to send again, also with another device's newer verdict coming in between. A comment goes with each, so both kinds of draft are in the batch. (The clocks matter only with another device.)
  const TROUBLE = { refused: `__db.failWrite(1, "invalid_argument", MARKER)`, slow: ``, "answer lost": `__db.failAfter(1, "timeout", MARKER)`, "lands after its error": `__db.failAfter(1, "timeout", MARKER, 900)` };
  const FAILS = ["refused", "lands after its error"], MEANWHILE = ", another device submits meanwhile", CHANGE = { ", then I reword the comment": i => edit("C" + i, "R" + i), ", then I delete the comment": i => del("C" + i) },   // the retry is then not the same set of rows: a new batch, or the first one's rows would be in it too
    LOST = [...Object.keys(TROUBLE), ...FAILS.map(t => t + MEANWHILE), ...Object.keys(CHANGE).map(c => "refused" + c)].map(t => "I submit, marker " + t);
  const possible = steps => { let draft = false; return steps.every(s => { const had = draft; draft = s === "I set" || s === "other tab drafts"; return !s.startsWith("I submit") || had; }); };
  const triples = names => names.flatMap(x => names.flatMap(y => names.map(z => [x, y, z]))).filter(possible);
  const runs = [...triples(STEPS), ...triples([...STEPS, ...LOST]).filter(t => t.filter(s => LOST.includes(s)).length === 1)];
  jobs.push(...[-60000, 60000].flatMap(mine => [-60000, 60000].flatMap(other => runs.filter(steps => mine < other || !steps.some(s => LOST.includes(s) && !s.endsWith(MEANWHILE))).map(steps => ({ skew: [mine, other], steps })))));
  // A verdict draft left behind (its delete was lost), its batch among the newest BATCHES the page listens to or older than them, that batch read late or not at all until Retry; `sent: false` is a newer draft that was never sent.
  jobs.push(...[true, false].flatMap(older => ["slow", "hung"].flatMap(read => [true, false].map(sent => ({ left: { older, read, sent } })))));
  const label = j => j.left ? `leftover draft; batch ${j.left.older ? "older than the newest" : "among the newest"}, read ${j.left.read}, ${j.left.sent ? "sent" : "never sent"}` : j.skew ? `${j.steps.join(", then ")}; clocks` : `${j.pair.join(", then ")}; ${j.mode}`;
    if (process.env.SEQ_ONLY) for (let i = jobs.length; i--;) if (!new RegExp(process.env.SEQ_ONLY).test(label(jobs[i]))) jobs.splice(i, 1);   // SEQ_ONLY=regex: only those runs, to look into one
  const total = jobs.length; let failure = null;
  const worker = async () => {
    const b = await launch(), ev = b.ev, sleep = ms => b.pass(ms); let script; await clock.install(b);   // sleep: on the page's clock, like every wait below
    b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
    const quiet = async () => { for (let ok = 0; ok < 4; await sleep(50)) ok = await ev(`__db.inflight()`) === 0 ? ok + 1 : 0; };
    // Devices whose clocks differ: each step is taken once the one before is on the page, so the last verdict set or submitted is the one shown, whatever the clocks say.
    const skewRun = async ({ skew: [mine, other], steps }) => {
      if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
      // (a lost answer needs this page's own marker snapshot to stay away long enough to press Submit again; a refused marker stays in the page's snapshots for a while after the refusal, the harsher of the two orders)
      script = await fx.install(b, steps.some(s => LOST.includes(s)) ? { snapshotLag: 600, refusalLag: 300 } : { ...MODES["ack before snapshot"].opts });
      const { identifier } = await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `window.__real = Date.now; Date.now = () => __real() + ${mine};` });
      try {
        await b.open(page, 1366); await fx.until(b, `document.querySelector(".vbtns button") && !document.querySelector(".vbtns button").disabled`, "the panel");
        let draft = null, sub = null;
        for (const [i, step] of steps.entries()) {
          const c = draft ?? sub, verdict = c ? NEXT[c[0]] : "changes", to = [verdict, verdict !== "approve"], at = `(__real() + ${other})`;
          if (step === "I set") { assert.ok(await ev(vpress(verdict)), "the press was taken"); draft = [verdict, verdict !== "approve" && !!c?.[1]]; }
          else if (step === "I submit") { await fx.until(b, `!document.getElementById("submit").disabled`, "Submit on"); await ev(`document.getElementById("submit").click()`); [sub, draft] = [draft, null]; }
          else if (step === "other tab drafts") { await ev(`(() => { const p = "data/users/u1/lists/drafts/v-A1", d = __db.docs("data/")[p]; __db.put(p, { kind: "verdict", node: "A1", verdict: ${q(to[0])}, blocking: ${to[1]}, tips: { A1: ${q(TIP)} }, author: "u1", at: Math.max(${at}, (d?.at ?? 0) + 1, ...Object.values(__db.docs("review/")).filter(r => r.node === "A1" && r.author === "u1" && r.verdict).map(r => r.at + 1)) }); })()`); draft = to; }
          else if (LOST.includes(step)) {
            const on = () => fx.until(b, `!document.getElementById("submit").disabled`, "Submit on"), press = `document.getElementById("submit").click()`, meanwhile = step.endsWith(MEANWHILE), change = Object.keys(CHANGE).find(c => step.endsWith(c)) ?? "", trouble = step.replace(MEANWHILE, "").replace(change, "").replace("I submit, marker ", "");
            await fx.comment(b, "a", i, "C" + i); await on(); const markers = `Object.entries(__db.docs("review/")).filter(([p, d]) => d.status && d.author === "u1").length`, had = await ev(markers);
            await ev(`__db.slow("^review/[^/]+$", 700); ${TROUBLE[trouble].replace("MARKER", q("^review/[^/]+$"))}; ${press}`);
            if (meanwhile) { await sleep(20); await ev(submits(`${at} + 60000`, `other${i}`, to)); }
            await sleep(300); await ev(press);   // while the marker is out: nothing is submitted, and a second press does nothing
            assert.deepEqual([await ev(PV), await ev(`document.getElementById("count").textContent`), await ev(`document.querySelectorAll(".cmt.draft").length`)], [draft, "1 comment, 1 verdict, submitting...", 1], `'${step}': both are still drafts while the marker is out`);
            if (FAILS.includes(trouble)) { await fx.until(b, `document.getElementById("err").textContent.startsWith("Submit failed")`, "the failure"); await on(); if (change) { assert.ok(await ev(CHANGE[change](i)), "the comment was changed"); await on(); } }
            else { const told = new Set(); await fx.until({ ev: async e => { told.add(await ev(`document.getElementById("err").textContent`)); return ev(e); } }, `document.getElementById("count").textContent.startsWith("No drafts")`, "submitted by itself"); assert.ok(![...told].some(t => t.startsWith("Submit failed")), `'${step}': it went in, so no failure is ever told`); }
            await ev(press); [sub, draft] = [draft, null];
            await quiet(); await sleep(700);
            assert.equal(await ev(`document.getElementById("err").textContent`), trouble === "answer lost" ? "Submitted, but the database's answer was lost. Reload to check." : "", `'${step}': no other error is left`);
            assert.deepEqual([await ev(`document.querySelectorAll(".cmt.draft").length`), await ev(`new Set([...document.querySelectorAll(".cmt.sent")].filter(c => /^[CR]${i}$/.test(c.querySelector("p").textContent)).map(c => c.dataset.id + c.querySelector("p").textContent)).size`)], [0, change.includes("delete") ? 0 : 1], `'${step}': the comment is submitted, as one comment (none if it was deleted)`);
            if (change.includes("reword")) assert.ok(await ev(`[...document.querySelectorAll(".cmt.sent p")].some(p => p.textContent === "R${i}")`), `'${step}': in its new wording`);
            assert.deepEqual(await ev(`(d => Object.entries(d).filter(([p, m]) => m.status === "submitted" && m.author === "u1" && ["comments", "verdicts"].some(k => Object.keys(d).filter(x => x.startsWith(p + "/" + k + "/")).length !== m[k === "comments" ? "count" : k])).map(([p]) => p))(__db.docs("review/"))`), [], `'${step}': every submitted batch holds the rows its marker counts`);
            assert.equal(await ev(markers) - had, meanwhile && trouble !== "refused" ? 2 : 1, `'${step}': no second batch, unless a newer verdict came and the first landed after all`);
          } else { await ev(`__db.remove("data/users/u1/lists/drafts/v-A1")`); await ev(submits(at, `other${i}`, to)); [sub, draft] = [to, null]; }
          await quiet(); await sleep(700);
          assert.deepEqual(await ev(`(() => { const was = {}, flat = d => JSON.stringify(Object.entries(d).sort()); return __db.log.filter(x => x.path.startsWith("review/")).filter(x => (was[x.path] ??= flat(x.data)) !== flat(x.data)).map(x => x.path); })()`), [], `after step ${i + 1}, '${step}': no doc of a batch is written again with other data`);
          assert.deepEqual([await ev(PV), await ev(`document.getElementById("count").textContent`)], [draft ?? sub, draft ? "1 verdict, not submitted" : "No drafts, nothing to submit"], `after step ${i + 1}, '${step}': the last verdict set or submitted is the one shown`);
        }
      } finally { await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier }); }
    };
    // another device submits a verdict of A1, newer than every one in the db
    const submits = (at, batch, [verdict, blocking]) => `(() => { const sent = Object.entries(__db.docs("review/")).reduce((t, [, d]) => d.verdict ? Math.max(t, d.sent + 1) : t, ${at}), batch = ${q(batch)};
      __db.put("review/" + batch + "/verdicts/A1", { node: "A1", verdict: ${q(verdict)}, blocking: ${blocking}, tips: { A1: ${q(TIP)} }, author: "u2", at: sent, batch, sent }); __db.put("review/" + batch, { status: "submitted", count: 0, verdicts: 1, at: sent, author: "u2" }); })()`;
    // Submit is never offered for a leftover draft that was sent; once everything is read, the page counts only a draft that was not.
    const leftRun = async ({ left: { older, read, sent } }) => {
      const at = older ? 10 : 1000, newest = BATCHES + 2, seed = { "data/users/u1/lists/drafts/v-A1": { kind: "verdict", node: "A1", verdict: "approve", blocking: false, tips: { A1: TIP }, author: "u1", at: sent ? at : at + 1 } };
      for (let i = 1; i <= newest; i++) {
        const mine = i === 1, t = mine ? at : i * 10;
        seed[`review/b${i}/verdicts/A1`] = { node: "A1", verdict: mine ? "approve" : "changes", blocking: !mine, tips: { A1: TIP }, author: mine ? "u1" : "u2", at: t, batch: `b${i}`, sent: t };
        seed[`review/b${i}`] = { status: "submitted", count: 0, verdicts: 1, at: t };
      }
      if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
      script = await fx.install(b, { seed, ...(read === "slow" ? { readDelay: { pattern: "^review/b1/", ms: 1500 } } : { hangRead: "^review/b1/verdicts" }) });
      const { identifier } = await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `new MutationObserver(() => { const s = document.getElementById("submit"); if (s && !s.disabled && /not submitted/.test(document.getElementById("count").textContent)) window.__offered = true; }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });` });
      try {
        await b.open(page, 1366);
        if (read === "hung") {
          await fx.until(b, `!document.getElementById("older").hidden`, "the read's time limit", 15000);
          assert.equal(await ev(`window.__offered === true`), false, "Submit is not offered while the old batch is not read");
          await ev(`__db.hangRead(null); document.getElementById("retry").click()`);
        }
        await fx.until(b, `document.getElementById("count").textContent === ${q(sent ? "No drafts, nothing to submit" : "1 verdict, not submitted")} && document.getElementById("submit").disabled === ${sent}`, "everything read", 8000);
        await quiet(); await sleep(200);
        if (sent) assert.equal(await ev(`window.__offered === true`), false, "Submit was never offered for a draft that was already sent");
        assert.deepEqual(await ev(PV), !sent || !older ? ["approve", false] : ["changes", true], "the page shows the newest verdict, or the draft that was never sent");
        assert.equal(await ev(`__db.log.filter(x => x.path.startsWith("review/")).length`), 0, "nothing was written");
      } finally { await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier }); }
    };
    try {
      for (let job; !failure && (job = jobs.shift());) {
        if (job.left) { try { await leftRun(job); } catch (e) { failure ||= new Error(label(job) + ": " + e.message); } continue; }
        if (job.skew) { try { await skewRun(job); } catch (e) { failure ||= new Error(`${job.steps.join(", then ")}; this device ${job.skew[0] / 1000}s, the other ${job.skew[1] / 1000}s: ${e.message}`); } continue; }
        const { mode, pair, T, single, fresh, bare } = job, where = `${pair.join(", then ")}; ${mode}${single ? "; one draft" : ""}${fresh ? "; from a fresh verdict draft" : ""}${bare ? ", none submitted" : ""}; Submit at ${T} ms`;
        try {
          if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
          const seeded = { ...(fresh ? vdraft : {}), ...(single ? { [`data/users/u1/lists/drafts/d1`]: seed[`data/users/u1/lists/drafts/d1`], "review/s0/verdicts/A1": seed["review/s0/verdicts/A1"], "review/s0": seed["review/s0"] } : seed) };
          if (bare) { delete seeded["review/s0/verdicts/A1"]; delete seeded["review/s0"]; }
          script = await fx.install(b, { ...MODES[mode].opts, seed: seeded }); await b.open(page, 1366);
          await fx.until(b, `document.querySelectorAll(".cmt.draft").length === ${single ? 1 : 2}`, "the drafts");
          await quiet(); await ev(MODES[mode].setup);
          // from the click on Submit, note every time the panel says there is no verdict, or shows a stale one (the older submitted verdict coming back)
          await ev(`window.__gone = []; new MutationObserver(() => { const t = document.getElementById("vstate")?.textContent ?? ""; if (window.__sent && /No verdict yet|stale: /.test(t)) __gone.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true })`);
          let model = { bodies: single ? ["keep"] : ["keep", "other"], touched: "keep", before: null, v: fresh ? { verdict: "approve", blocking: false } : null, sub: bare ? null : { verdict: "approve", blocking: false, stale: true }, mk: { file: false, node: false } }, frozen = null, shown = null;
          const attempt = async () => {
            const r = await ev(`(s => ({ en: !s.disabled, shown: [...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent), v: ${PV}, click: s.disabled || (window.__sent = true, s.click()) }))(document.getElementById("submit"))`);
            if (r.en && !frozen) { frozen = { bodies: [...model.bodies], v: model.v, shownV: [shownV(model).verdict, shownV(model).blocking] }; shown = r; }
          };
          const gap = isExt(pair[1]) ? 220 : MODES[mode].gap;
          for (const [i, name] of pair.entries()) { if (i) await sleep(gap); const a = ALL[name](model, i + 1), took = a && await ev(a.js); if (took) model = { v: model.v, sub: model.sub, mk: model.mk, ...a.to }; else if (a?.ext) throw new Error("the other tab's action found no draft in the db (too early): the pair tested nothing"); }
          await sleep(T - gap); await attempt();
          await quiet();
          if (!frozen) { await attempt(); if (!frozen) { assert.deepEqual(model.bodies, [], "Submit is enabled once the db is quiet, unless no draft is left"); assert.equal(model.v, null, "nor a verdict draft"); } await quiet(); }
          const docs = await ev(`__db.docs("review/")`), batches = Object.entries(docs).filter(([p, d]) => /^review\/[^/]+$/.test(p) && d.author === "u1");
          const sent = Object.entries(docs).filter(([p]) => /^review\/[^/]+\/comments\//.test(p)).map(([, d]) => d.body), sentV = Object.entries(docs).filter(([p]) => batches[0] && p === batches[0][0] + "/verdicts/A1").map(([, d]) => [d.verdict, d.blocking]);
          assert.equal(batches.length, frozen ? 1 : 0, frozen ? "one batch" : "no batch when there is nothing to send");
          frozen ??= { bodies: [], v: null }; shown ??= { shown: await ev(`[...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent)`), v: frozen.shownV };
          assert.deepEqual(sorted(sent), sorted(frozen.bodies), "the batch holds the drafts the reviewer had made at the click");
          assert.deepEqual(sorted(shown.shown), sorted(frozen.bodies), "and those are the drafts that were shown at the click");
          assert.deepEqual(sentV, frozen.v ? [[frozen.v.verdict, frozen.v.blocking]] : [], "the batch holds the verdict the reviewer had made at the click, or none");
          if (frozen.shownV) assert.deepEqual(shown.v, frozen.shownV, "the verdict the page showed at the click is the draft the reviewer made, else the submitted one");
          // when it is quiet the page shows what the db says: the reviewer's draft, else the newest submitted batch's verdict; the counter counts the drafts the db holds; a reload shows the same
          const settled = async what => {
            const t = await ev(TRUTH), got = await ev(PV), text = await ev(`document.getElementById("count").textContent`);
            assert.deepEqual(got, t.cur, what + ": the verdict shown is the db's draft, else its newest submitted verdict");
            assert.equal(text, t.drafts ? `${t.drafts}, not submitted` : "No drafts, nothing to submit", what + ": the counter is the number of drafts the db holds");
            const want = [model.mk.file, model.mk.node]; assert.deepEqual([await ev(MK), await ev(MKDB)], [want, want], what + ": the read marks on the page, and in the db, are the last ones asked for");
          };
          await quiet(); await sleep(mode === "ack before snapshot" ? 400 : 100); await settled("when quiet");
          if (frozen.v) assert.deepEqual(await ev(`__gone`), [], "after Submit the verdict just submitted never gives way to 'No verdict yet.' or to the older one");
          if (mode === "fixed latency") {
            const everything = await ev(`__db.docs("")`);
            await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script }); script = await fx.install(b, { seed: everything }); await b.open(page, 1366);
            await fx.until(b, `document.querySelector(".vbtns button") && !document.querySelector(".vbtns button").disabled && !document.getElementById("readnode").disabled`, "the page after a reload"); await sleep(100); await settled("after a reload");
          }
        } catch (e) { failure ||= new Error(where + ": " + e.message); }
      }
    } finally { await b.close(); }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  if (failure) throw failure;
  console.log(`sequences ok (${total} runs)`);
})().catch(e => { console.error("AntiqueSteps sequences.js: " + e.message); process.exit(1); });
