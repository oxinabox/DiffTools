// What Submit sends is what the reviewer did, however slow or late the db is. The reviewer makes two actions in a row through the page (every ordered pair of
// add / edit / edit the same draft again / edit it back to what it was / delete / delete the draft last touched / cancel, which with the Save inside add and edit covers save and cancel while a
// save runs) and presses Submit at a few moments; once the batch has landed, the comments it holds must be exactly the drafts the reviewer had made by the click
// (and those the page showed at the click). If the page refuses the click, it is tried again once the db is quiet. The pairs are generated, not picked.
// A second kind of action is another tab: it rewords or deletes the draft the reviewer last touched, straight in the db. The page cannot know until a snapshot says so,
// so for those pairs Submit is pressed late, after the lag and after an acknowledgement's life (3 s): then the page must show, and Submit send, what the db holds.
// Three stub modes (dbstub.js): fixed write latency, seeded random latency, and "ack before snapshot" (a write is answered, its snapshot comes later and may
// be older than what the page already knows). Several browsers share the jobs.
// node sequences.js PAGE.html     Exits 1, saying which pair, mode and moment failed.
const assert = require("node:assert/strict"), { launch } = require("./cdp"), fx = require("./commentfx");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: sequences.js PAGE.html"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms)), q = JSON.stringify;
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
const isExt = n => /^other tab/.test(n);
// another tab acts second, after a write that makes or changes the draft it acts on
const WRITES = ["add", "edit", "edit again", "edit back"];
const PAIRS = Object.keys(ACTIONS).filter(a => !isExt(a)).flatMap(a => Object.keys(ACTIONS).filter(b => !isExt(b) || WRITES.includes(a)).map(b => [a, b]));
const sorted = l => [...l].sort();

(async () => {
  const probe = await launch();   // where the first added and the first removed line are, for the two drafts every run starts with
  await probe.open(page, 1366);
  const at = k => probe.ev(`(r => ({ path: r.dataset.path, line: +r.dataset.line, text: r.querySelector("pre").textContent, tip: document.querySelector("#A1-all").dataset.tip, side: r.dataset.side }))(${fx.row(k, 0)})`);
  const [pa, pd] = [await at("a"), await at("d")];
  await probe.close();
  const row = (id, body, w, n) => ({ [`data/users/u1/lists/drafts/${id}`]: { node: "A1", commit: null, tip: w.tip, path: w.path, side: w.side, line: w.line, text: w.text, key: JSON.stringify([w.tip, w.path, w.side, w.line, w.text]), body, author: "u1", at: n } });
  const seed = { ...row("d1", "keep", pa, 1), ...row("d2", "other", pd, 2) };

  // the other-tab pairs also run with ONE draft in the db (a second draft's snapshots used to hide a stale acknowledgement)
const jobs = Object.entries(MODES).flatMap(([mode, m]) => PAIRS.filter(pair => !(m.noOther && isExt(pair[1])) && !(m.writesFirst && !WRITES.includes(pair[0]))).flatMap(pair => (isExt(pair[1]) ? [LATE] : m.moments).flatMap(T => [{ mode, pair, T }, ...(isExt(pair[1]) ? [{ mode, pair, T, single: true }] : [])])));
  const total = jobs.length; let failure = null;
  const worker = async () => {
    const b = await launch(), ev = b.ev; let script;
    b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
    const quiet = async () => { for (let ok = 0; ok < 4; await sleep(50)) ok = await ev(`__db.inflight()`) === 0 ? ok + 1 : 0; };
    try {
      for (let job; !failure && (job = jobs.shift());) {
        const { mode, pair, T, single } = job, where = `${pair.join(", then ")}; ${mode}${single ? "; one draft" : ""}; Submit at ${T} ms`;
        try {
          if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
          script = await fx.install(b, { ...MODES[mode].opts, seed: single ? { [`data/users/u1/lists/drafts/d1`]: seed[`data/users/u1/lists/drafts/d1`] } : seed }); await b.open(page, 1366);
          await fx.until(b, `document.querySelectorAll(".cmt.draft").length === ${single ? 1 : 2}`, "the drafts");
          await quiet(); await ev(MODES[mode].setup);
          let model = { bodies: single ? ["keep"] : ["keep", "other"], touched: "keep", before: null }, frozen = null, shown = null;
          const attempt = async () => {
            const r = await ev(`(s => ({ en: !s.disabled, shown: [...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent), click: s.disabled || s.click() }))(document.getElementById("submit"))`);
            if (r.en && !frozen) { frozen = [...model.bodies]; shown = r.shown; }
          };
          await Promise.all([
            (async () => { for (const [i, name] of pair.entries()) { if (i) await sleep(isExt(name) ? 220 : MODES[mode].gap); const a = ACTIONS[name](model, i + 1), took = a && await ev(a.js); if (took) model = a.to; else if (a?.ext) throw new Error("the other tab's action found no draft in the db (too early): the pair tested nothing"); } })(),
            (async () => { await sleep(T); await attempt(); })(),
          ]);
          await quiet();
          if (!frozen) { await attempt(); if (!frozen) assert.deepEqual(model.bodies, [], "Submit is enabled once the db is quiet, unless no draft is left"); await quiet(); }
          const docs = await ev(`__db.docs("review/")`), sent = Object.entries(docs).filter(([p]) => /^review\/[^/]+\/comments\//.test(p)).map(([, d]) => d.body);
          assert.equal(Object.keys(docs).filter(p => /^review\/[^/]+$/.test(p)).length, frozen ? 1 : 0, frozen ? "one batch" : "no batch when there is nothing to send");
          frozen ??= []; shown ??= await ev(`[...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent)`);
          assert.deepEqual(sorted(sent), sorted(frozen), "the batch holds the drafts the reviewer had made at the click");
          assert.deepEqual(sorted(shown), sorted(frozen), "and those are the drafts that were shown at the click");
        } catch (e) { failure ||= new Error(where + ": " + e.message); }
      }
    } finally { await b.close(); }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  if (failure) throw failure;
  console.log(`sequences ok (${total} runs)`);
})().catch(e => { console.error("AntiqueSteps sequences.js: " + e.message); process.exit(1); });
