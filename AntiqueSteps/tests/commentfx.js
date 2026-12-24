// Comments on screen for the checks that look at pixels (themes.js, the screenshots): open the page with the db stub, then through the page's own UI make
// a submitted comment, a draft on an added line, a draft on a removed line, an outdated draft (its line is gone), and leave a composer open with text in it.
// All on node A1's whole diff. Usage: const { install, populate } = require("./commentfx"); await install(b); await b.open(...); await populate(b);
const fs = require("fs"), path = require("path"), stubSource = fs.readFileSync(path.join(__dirname, "dbstub.js"), "utf8"), q = JSON.stringify, sleep = ms => new Promise(r => setTimeout(r, ms));

// every page the browser opens from now on starts with window.claude = a stub (see dbstub.js for opts)
exports.install = async (b, opts = {}) => (await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `${stubSource};window.__db = makeStub(${JSON.stringify(opts)}); window.claude = __db.claude;` })).identifier;

// If the page has clock.js, the wait is on its clock. The page itself is asked, through `ev`: a `b` that lacks anything else cannot wait in real time by mistake while the page stands still.
const until = async (b, expr, what, ms = 3000) => { for (; !await b.ev(`!!(${expr})`); ms -= 50) { if (ms <= 0) throw new Error("timed out waiting for " + what); await b.ev(`window.__pass?.(50).then(() => true)`) || await sleep(50); } };
const row = (k, n) => `document.querySelectorAll("#A1-all .row.${k}")[${n}]`;
// Comment on the n-th row of kind k (a added, d removed) of A1's whole diff through the page's own composer; save = false leaves it open with the text in it.
const comment = async (b, k, n, text, save = true) => {
  await b.ev(`${row(k, n)}.querySelector("button.add").click()`);
  await until(b, `document.querySelector(".composer textarea")`, "a composer");
  await b.ev(`(e => { e.value = ${q(text)}; e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector(".composer textarea"))`);
  if (save) { await b.ev(`document.querySelector(".composer .save").click()`); await until(b, `!document.querySelector(".composer")`, "the draft saved"); }
};
Object.assign(exports, { until, comment, row });

exports.populate = async b => {
  await until(b, `document.documentElement.dataset.db === "ok"`, "the db handle");
  await comment(b, "a", 0, "This one was sent in the batch.");
  await b.ev(`document.getElementById("submit").click()`);
  await until(b, `document.querySelector(".cmt.sent")`, "a submitted comment");
  await comment(b, "d", 0, "A draft on a removed line: why was this dropped?");
  await comment(b, "a", 2, "A draft on an added line, with a long path-like word so the card has to wrap: " + "unobtainium/".repeat(12));
  await b.ev(`__db.put("data/users/u1/lists/drafts/zz", { node: "A1", commit: null, tip: "old", path: "gone.py", side: "new", line: 3, text: "total = unobtainium_sum(items)", key: "k", body: "Made on a line that is gone since.", author: "u1", at: 1 })`);
  await until(b, `document.querySelector("#outdated .cmt")`, "an outdated comment");
  await comment(b, "a", 4, "Typed, not saved yet.", false);
};
