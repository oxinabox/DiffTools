// What Submit sends is what the reviewer did, however slow the db is: against a stub whose writes take time (a fixed wait, and a seeded random one), the reviewer
// adds, edits, saves, cancels and deletes drafts through the page, and presses Submit at several moments of that. Once the batch has landed, the comments it holds
// must be exactly the drafts the reviewer had made by the click (and the ones shown at the click). If the page refuses the click, it is tried again once the db is quiet.
// node sequences.js PAGE.html     Exits 1, saying which sequence, variant and moment failed.
const fs = require("fs"), path = require("path"), assert = require("node:assert/strict"), { launch } = require("./cdp"), fx = require("./commentfx");
const [page] = process.argv.slice(2), stubSource = fs.readFileSync(path.join(__dirname, "dbstub.js"), "utf8");
if (!page) { console.error("usage: sequences.js PAGE.html"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms)), q = JSON.stringify;
const MS = 300, GAP = 120;
// per variant: how the stub's writes are slowed (setup, run in the page), the stub's options (snapshotLag: the write is answered, and the snapshot that has it
// comes 400 ms later), and when Submit is pressed (ms after the first action)
const VARIANTS = {
  fixed: { setup: `__db.slow(".", ${MS})`, opts: {}, moments: [0, 150, 350] },
  jitter: { setup: `__db.jitter(7, ${MS})`, opts: {}, moments: [0, 250] },
  "ack before snapshot": { setup: `__db.slow(".", 100)`, opts: { snapshotLag: 400 }, moments: [150, 550] },
};
// what the reviewer does, as the page's own controls (once a Submit runs the page refuses Edit and Delete, so those do nothing); each changes the model of what the drafts should be
const OPS = {
  add: { go: `(r => { r.querySelector("button.add").click(); const t = document.querySelector(".composer textarea"); t.value = "ADDED"; t.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".composer .save").click(); })(${fx.row("a", 2)})`, to: m => [...m, "ADDED"] },
  edit: { go: `(c => { c?.querySelector(".edit").click(); const t = document.querySelector(".composer textarea"); if (!t) return; t.value = "EDITED"; t.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".composer .save").click(); })([...document.querySelectorAll(".cmt.draft")].find(c => c.querySelector("p").textContent === "keep"))`, to: m => m.map(b => b === "keep" ? "EDITED" : b) },
  cancel: { go: `document.querySelector(".composer .cancel")?.click()`, to: m => m },   // while a save is running, the page must not drop the edit
  editback: { go: `(c => { c?.querySelector(".edit").click(); const t = document.querySelector(".composer textarea"); if (!t) return; t.value = "keep"; t.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".composer .save").click(); })([...document.querySelectorAll(".cmt.draft")].find(c => c.querySelector("p").textContent === "EDITED"))`, to: m => m.map(b => b === "EDITED" ? "keep" : b) },
  deladded: { go: `[...document.querySelectorAll(".cmt.draft")].find(c => c.querySelector("p").textContent === "ADDED")?.querySelector(".del").click()`, to: m => m.filter(b => b !== "ADDED") },
  del: { go: `[...document.querySelectorAll(".cmt.draft")].find(c => c.querySelector("p").textContent === "DELETED")?.querySelector(".del").click()`, to: m => m.filter(b => b !== "DELETED") },
};
// `only`: the variant it is for (the second action comes after the first one's answer but before its snapshot, which needs a snapshot that lags); `gap`: ms between the actions
const SEQUENCES = { delete: { ops: ["del"] }, "edit, save, cancel": { ops: ["edit", "cancel"] }, add: { ops: ["add"] }, "add, delete": { ops: ["add", "del"] },
  "add, delete what was added": { ops: ["add", "deladded"], only: "ack before snapshot", gap: 160 }, "edit, edit back": { ops: ["edit", "editback"], only: "ack before snapshot", gap: 160 } };

(async () => {
  const b = await launch(), ev = b.ev; let script;
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  const fresh = async variant => {
    if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
    script = await fx.install(b, VARIANTS[variant].opts); await b.open(page, 1366);
    await fx.until(b, `document.documentElement.dataset.db === "ok"`, "the db handle");
    await fx.comment(b, "a", 0, "keep"); await fx.comment(b, "d", 0, "DELETED");
    await quiet(); await ev(VARIANTS[variant].setup);
  };
  const quiet = async () => { for (let ok = 0; ok < 4; await sleep(100)) ok = await ev(`__db.inflight()`) === 0 ? ok + 1 : 0; };
  const sorted = l => [...l].sort();
  try {
    for (const variant of Object.keys(VARIANTS)) for (const [name, { ops, only, gap = GAP }] of Object.entries(SEQUENCES)) if (!only || only === variant) for (const T of VARIANTS[variant].moments) {
      const where = `${name}, ${variant} writes, Submit at ${T} ms`;
      await fresh(variant);
      let model = ["keep", "DELETED"], frozen = null, shown = null;
      const attempt = async () => {
        const r = await ev(`(s => ({ en: !s.disabled, shown: [...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent), click: s.disabled || s.click() }))(document.getElementById("submit"))`);
        if (r.en && !frozen) { frozen = [...model]; shown = r.shown; }
      };
      await Promise.all([
        (async () => { for (const [i, op] of ops.entries()) { await sleep(i ? gap : 0); await ev(OPS[op].go); model = OPS[op].to(model); } })(),
        (async () => { await sleep(T); await attempt(); })(),
      ]);
      await quiet();
      if (!frozen) { await attempt(); assert.ok(frozen, where + ": Submit is enabled once the db is quiet"); await quiet(); }
      const docs = await ev(`__db.docs("review/")`), sent = Object.entries(docs).filter(([p]) => /^review\/[^/]+\/comments\//.test(p)).map(([, d]) => d.body);
      assert.equal(Object.keys(docs).filter(p => /^review\/[^/]+$/.test(p)).length, 1, where + ": one batch");
      assert.deepEqual(sorted(sent), sorted(frozen), where + ": the batch holds the drafts the reviewer had made at the click");
      assert.deepEqual(sorted(shown), sorted(frozen), where + ": and those are the drafts that were shown at the click");
    }
  } finally { await b.close(); }
  console.log("sequences ok");
})().catch(e => { console.error("AntiqueSteps sequences.js: " + e.message); process.exit(1); });
