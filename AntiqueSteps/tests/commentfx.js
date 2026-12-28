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

// Drafts on the whole node A1, a file of it, a commit and a file in that commit (opened for them), and on a node that is not in the stack, with a verdict: they come from the db, as another tab's would.
exports.addWide = async b => {
  await b.ev(`__db.put("review/bz/comments/zs-5", { node: "Z9", commit: null, tip: "0123456789abcdef", scope: "file", path: "src/feed.py", key: "k", body: "A submitted one on it.", author: "u2", at: 5, batch: "bz" }); __db.put("review/bz", { status: "submitted", count: 1, at: 6 })`);
  await b.ev(`(() => { const n = JSON.parse(document.getElementById("data").textContent).nodes.find(n => n.id === "A1"), c = n.commits[0], P = "data/users/u1/lists/drafts/", at = s => document.querySelector(s + " .fhead .wide").dataset.path;
    const on = { commit: c.sha, tip: c.sha, subject: c.subject }, whole = { commit: null, tip: n.tip }, away = { node: "Z9", key: "k", author: "u1", commit: null, tip: "0123456789abcdef" };
    const put = (id, d) => __db.put(P + id, { node: "A1", key: "k", author: "u1", at: 20, ...d });
    put("w1", { scope: "node", ...whole, body: "On the whole node." }); put("w2", { scope: "file", ...whole, path: at("#A1-all"), body: "On a whole file." });
    put("w3", { scope: "commit", ...on, body: "On a whole commit." }); put("w4", { scope: "file", ...on, path: at("section.node details"), body: "On a file in a commit." });
    put("z1", { ...away, path: "src/feed.py", side: "new", line: 12, text: "total = sum(items)", body: "On a line of a branch that left the stack." }); put("z2", { ...away, scope: "file", path: "src/feed.py", body: "On a file of it." });
    __db.put(P + "v-Z9", { kind: "verdict", node: "Z9", verdict: "changes", blocking: true, tips: { Z9: "0123456789abcdef" }, author: "u1", at: 21 }); })()`);
  await until(b, `document.querySelectorAll("section.node .cmts .cmt.draft").length >= 4 && document.querySelectorAll("#gone .cmt").length === 4`, "the wide drafts");
  await b.ev(`document.querySelector("#gone details").open = true`);
};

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
