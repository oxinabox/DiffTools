// The page's comments against an in-memory stand-in for the artifact database (tests/dbstub.js): node comments.js PAGE.html [--shots DIR]
// PAGE.html is a built example page. Each scenario opens it fresh with a stub (`claude.use("db")`) holding what the scenario needs, drives the page
// with clicks and typing, and asserts on the page and on the stub's docs and write log. The real db service is not reached from here.
// Exits 1, saying which check failed.
const fs = require("fs"), path = require("path"), assert = require("node:assert/strict"), { launch } = require("./cdp"), clock = require("./clock"), fx = require("./commentfx");
const [page] = process.argv.slice(2), stubSource = fs.readFileSync(path.join(__dirname, "dbstub.js"), "utf8");
if (!page) { console.error("usage: comments.js PAGE.html"); process.exit(2); }
const DRAFTS = "data/users/u1/lists/drafts/", q = s => JSON.stringify(s);

(async () => {
  const b = await launch(), sleep = ms => b.pass(ms); let script; await clock.install(b);   // every wait below is on the page's clock (clock.js)
  const ev = b.ev;
  // Leaving a page with drafts asks first (beforeunload); once a real key press has been sent, Chromium shows that question, and the test leaves anyway.
  const dialogs = [];
  b.on("Page.javascriptDialogOpening", d => { dialogs.push(d.type); b.cmd("Page.handleJavaScriptDialog", { accept: true }); });
  // open the page with a stub made from `opts` (see dbstub.js) as window.claude
  const fresh = async (opts = {}, width = 1366) => {
    if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
    ({ identifier: script } = await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `${stubSource};window.__db = makeStub(${JSON.stringify(opts)}); window.claude = __db.claude;` }));
    await b.open(page, width);
  };
  const until = (expr, what, ms) => fx.until(b, expr, what, ms);
  const click = s => ev(`document.querySelector(${q(s)}).click()`);
  const type = (s, text) => ev(`(e => { e.value = ${q(text)}; e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector(${q(s)}))`);
  const docs = prefix => ev(`__db.docs(${q(prefix)})`), log = () => ev(`__db.log.map(w => w.op + " " + w.path)`);
  // the n-th added line of A1's whole diff (a row with a + button), its id, and what sits right after it
  const ROW = (k = "a", n = 0) => `document.querySelectorAll("#A1-all .row.${k}")[${n}]`;
  const rowId = (k, n) => ev(`${ROW(k, n)}.id`), after = id => `document.getElementById(${q(id)}).nextElementSibling`;
  const draftsOf = async () => Object.values(await docs(DRAFTS));
  const draft = (k, n, text) => fx.comment(b, k, n, text);
  const text = (sel) => ev(`document.querySelector(${q(sel)}).textContent`);

  try {
    // ---- the composer: our own + on each row, the shell's gone
    await fresh();
    await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    assert.deepEqual(await ev(`__db.log`), [], "opening the page writes nothing");
    const bad = await ev(`[...document.querySelectorAll("#review .row")].filter(r => r.classList.contains("h") ? r.querySelector("button") : !(r.querySelector("button.add") && /^Comment on (added|removed|unchanged) line \\d+ of \\S+$/.test(r.querySelector("button.add").getAttribute("aria-label")))).length`);
    assert.equal(bad, 0, "every code row has a + button whose label names the line, and a hunk header has none");
    assert.equal(await ev(`typeof document.querySelector("#review .row button.add").click`), "function");
    assert.equal(await ev(`document.querySelector("#review .row button.add").tagName`), "BUTTON", "the + is a real button, so Tab and Enter work");
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 0);

    const id1 = await rowId("a", 0);
    await click(`#${id1} button.add`);
    await until(`${after(id1)}?.classList.contains("composer")`, "a composer under the row");
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 1, "one composer");
    assert.equal(await ev(`document.querySelector(".composer .save").disabled`), true, "empty text cannot be saved");
    await type(".composer textarea", "   \n ");
    assert.equal(await ev(`document.querySelector(".composer .save").disabled`), true, "blanks cannot be saved either");
    await type(".composer textarea", "text that is thrown away");
    await click(".composer .cancel");
    await until(`!document.querySelector(".composer")`, "Cancel closes the composer");
    assert.deepEqual(await log(), [], "Cancel leaves nothing in the db");
    assert.equal(await ev(`document.querySelectorAll(".cmt").length`), 0, "and no badge on the row");

    await click(`#${id1} button.add`);
    await until(`document.querySelector(".composer textarea")`, "composer");
    assert.equal(await ev(`document.activeElement === document.querySelector(".composer textarea")`), true, "the composer takes focus");
    await type(".composer textarea", "Why not use the feed here?");
    assert.equal(await ev(`document.querySelector(".composer .save").disabled`), false);
    await click(".composer .save");
    await until(`${after(id1)}?.classList.contains("cmts")`, "a draft badge appears on that row");
    assert.equal(await ev(`${after(id1)}.querySelector(".badge").textContent`), "Draft");
    assert.match(await ev(`${after(id1)}.textContent`), /Why not use the feed here\?/);
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 0, "saving closes the composer");
    let ds = await draftsOf();
    assert.equal(ds.length, 1, "one draft doc");
    assert.deepEqual(Object.keys(await docs("")).map(p => p.replace(/[^/]+$/, "")), [DRAFTS], "drafts live under data/users/<id>/lists/drafts, nowhere else");
    assert.equal(ds[0].body, "Why not use the feed here?");
    assert.equal(ds[0].node, "A1"); assert.equal(ds[0].side, "new"); assert.equal(ds[0].author, "u1"); assert.equal(ds[0].commit, null);
    assert.equal(ds[0].text, await ev(`${ROW("a", 0)}.querySelector("pre").textContent`), "the draft quotes the line's text");
    assert.equal(ds[0].line, await ev(`+${ROW("a", 0)}.dataset.line`));

    // ---- edit and delete, before Submit: the only way to change a comment
    await click(`#${id1} + .cmts .edit`);
    await until(`document.querySelector(".composer textarea")`, "the composer opens to edit");
    assert.equal(await ev(`document.querySelector(".composer textarea").value`), "Why not use the feed here?", "editing starts from the draft's text");
    assert.equal(await ev(`document.querySelectorAll(".cmt").length`), 0, "the draft being edited is not shown twice");
    await type(".composer textarea", "Why not the feed?");
    await click(".composer .save");
    await until(`/Why not the feed\\?/.test(${after(id1)}?.textContent)`, "the edited text");
    ds = await draftsOf();
    assert.deepEqual(ds.map(d => d.body), ["Why not the feed?"], "an edit changes the one doc, it adds none");
    assert.deepEqual(await log(), [`set ${Object.keys(await docs(DRAFTS))[0]}`, `update ${Object.keys(await docs(DRAFTS))[0]}`]);
    // a second draft on another line, then delete the first
    const id2 = await rowId("d", 0);
    await click(`#${id2} button.add`); await until(`document.querySelector(".composer textarea")`, "composer 2");
    await type(".composer textarea", "Removed, but why?"); await click(".composer .save");
    await until(`document.querySelectorAll(".cmt.draft").length === 2`, "two drafts");
    assert.deepEqual((await draftsOf()).map(d => [d.side, d.body]).sort(), [["new", "Why not the feed?"], ["old", "Removed, but why?"]], "a comment on a removed line is on the old side");
    await click(`#${id2} + .cmts .del`);   // the second draft, so a delete that took the first would show
    await until(`document.querySelectorAll(".cmt.draft").length === 1`, "one draft after the delete");
    assert.deepEqual((await draftsOf()).map(d => d.body), ["Why not the feed?"], "the delete removed exactly that doc");
    assert.equal(await ev(`document.getElementById(${q(id2)}).nextElementSibling?.classList.contains("cmts") === true`), false);

    // ---- the counter and the guard against leaving with drafts
    assert.equal(await ev(`document.getElementById("count").textContent`), "1 comment, not submitted");
    const leave = () => ev(`(e => { dispatchEvent(e); return e.defaultPrevented; })(new Event("beforeunload", { cancelable: true }))`);
    assert.equal(await leave(), true, "leaving with a draft is warned about");
    await click(`#${id2} button.add`); await until(`document.querySelector(".composer textarea")`, "composer 3");
    await type(".composer textarea", "Third"); await click(".composer .save");
    await until(`document.querySelectorAll(".cmt.draft").length === 2`, "two drafts again");
    assert.equal(await ev(`document.getElementById("count").textContent`), "2 comments, not submitted");
    assert.equal(await leave(), true);
    for (const d of Object.keys(await docs(DRAFTS))) await ev(`__db.claude.use("db").then(db => db.doc(${q(d)}).delete())`);
    await until(`document.getElementById("count").textContent.startsWith("No drafts")`, "the counter at zero");
    assert.equal(await leave(), false, "with no drafts leaving is not warned about");
    // text typed and not saved is not a draft: the counter says so, and leaving asks, as long as there is some
    await click(`#${id2} button.add`); await until(`document.querySelector(".composer textarea")`, "composer 4");
    for (const typed of ["Typed only", "  "]) {
      await type(".composer textarea", typed);
      assert.deepEqual([await text("#count"), await leave()], ["No drafts, nothing to submit" + (typed.trim() ? " (a comment is typed but not saved)" : ""), !!typed.trim()], q(typed));
    }
    await click(".composer .cancel");

    // ---- Submit: the shared rows first, the marker last; a failure midway leaves no marker and keeps the drafts; a retry makes no duplicate rows
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    assert.equal(await ev(`document.getElementById("submit").disabled`), true, "Submit is disabled at 0 drafts");
    await draft("a", 0, "First, on an added line."); await draft("d", 0, "Second, on a removed line.");
    assert.equal(await ev(`document.getElementById("submit").disabled`), false);
    const keysOf = async prefix => Object.keys(await docs(prefix)).sort();
    const rowIds = await Promise.all([ev(`${ROW("a", 0)}.id`), ev(`${ROW("d", 0)}.id`)]);
    ;(await ev(`__db.failWrite(2)`));
    await click("#submit");
    await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "a visible error");
    assert.match(await text("#err"), /may or may not have been written.*if you change nothing before that, nothing is applied twice/, "a failed write does not claim nothing was written, and promises no more than the retry keeps");
    assert.equal(await ev(`document.getElementById("err").getAttribute("role")`), "alert");
    assert.equal((await keysOf("review/")).filter(k => /^review\/[^/]+$/.test(k)).length, 0, "no marker after a failure midway: nothing is submitted");
    assert.equal((await draftsOf()).length, 2, "the drafts are all kept");
    assert.equal(await ev(`document.getElementById("count").textContent`), "2 comments, not submitted");
    assert.equal(await ev(`document.getElementById("submit").disabled`), false, "Submit stays usable");
    assert.equal(await ev(`document.querySelectorAll(".cmt.draft").length`), 2);
    const before = (await log()).length;
    // a double click: the second click finds Submit busy
    await ev(`(b => { b.click(); b.click(); })(document.getElementById("submit"))`);
    await until(`document.getElementById("count").textContent.startsWith("No drafts")`, "the batch submitted");
    const run = (await log()).slice(before), marker = run.findIndex(w => /^set review\/[^/]+$/.test(w));
    assert.equal(run.filter(w => /^set review\/[^/]+$/.test(w)).length, 1, "one marker even after a double click: " + run);
    assert.ok(marker > 0 && run.slice(0, marker).every(w => /^set review\/[^/]+\/comments\//.test(w)), "every shared row is written before the marker: " + run);
    assert.ok(run.slice(marker + 1).every(w => w.startsWith("delete data/users/u1/lists/drafts/")) && run.slice(marker + 1).length === 2, "the drafts are deleted only after the marker: " + run);
    const all = await docs("review/"), rows = Object.entries(all).filter(([k]) => k.includes("/comments/")), markers = Object.entries(all).filter(([k]) => !k.includes("/comments/"));
    assert.equal(rows.length, 2, "two shared rows, no duplicates from the retry"); assert.equal(markers.length, 1);
    assert.deepEqual([markers[0][1].status, markers[0][1].count, markers[0][1].author], ["submitted", 2, "u1"]);
    assert.ok(rows.every(([k, d]) => k.startsWith(markers[0][0] + "/comments/") && d.batch === markers[0][0].slice(7) && d.author === "u1" && !("status" in d)), "rows sit under the marker's batch and carry the author");
    assert.deepEqual(await draftsOf(), [], "submitted drafts leave the drafts path");
    assert.equal(await ev(`document.querySelectorAll(".cmt.draft").length`), 0);
    assert.equal(await ev(`document.querySelectorAll(".cmt.sent").length`), 2, "they show as submitted");
    assert.equal(await ev(`document.querySelectorAll(".cmt.sent .edit, .cmt.sent .del").length`), 0, "a submitted comment is read-only");
    for (const id of rowIds) assert.equal(await ev(`document.getElementById(${q(id)}).nextElementSibling.querySelector(".cmt.sent .badge").textContent`), "Submitted", "in place, under its own line");
    assert.equal(await ev(`document.getElementById("submit").disabled`), true);

    // a draft whose delete fails after the marker went in is not shown twice or counted: its submitted row has its id
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await draft("d", 0, "Two.");
    await ev(`__db.failWrite(4)`);   // rows 1, 2, marker 3, then the first delete
    await click("#submit");
    await until(`document.querySelectorAll(".cmt.sent").length === 2`, "both submitted");
    assert.equal((await draftsOf()).length, 1, "the draft whose delete failed is still in the db");
    assert.equal(await ev(`document.querySelectorAll(".cmt.draft").length`), 0, "but not shown as a draft");
    assert.equal(await ev(`document.getElementById("count").textContent`), "No drafts, nothing to submit");

    // ---- author: two people's submitted comments both show, labelled; a half-written batch is not shown
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    const put = (batch, id, author, row, extra = {}) => ev(`(r => __db.put("review/${batch}/comments/${id}", { node: "A1", commit: null, tip: "t", path: r.dataset.path, side: r.dataset.side, line: +r.dataset.line, text: r.querySelector("pre").textContent, key: "k", body: "by ${author}", batch: "${batch}", author: ${q(author)}, at: ${id.length}, ...${q(extra)} }))(${ROW(...(extra.which ?? ["a", 0]))})`);
    await put("b1", "x1", "u1", 0); await put("b1", "x2", "u2", 0, { which: ["a", 1] }); await put("b1", "x3", "u2", 0, { which: ["d", 0] });
    await put("b2", "y1", "u2", 0);   // rows of a batch with no marker yet
    await ev(`__db.put("review/b1", { status: "submitted", count: 3, author: "u2", at: 1, tips: {} })`);
    await until(`document.querySelectorAll(".cmt.sent").length === 3`, "the submitted batch's comments");
    assert.deepEqual(await ev(`[...document.querySelectorAll(".cmt.sent")].map(c => c.querySelector(".who").textContent.replace("Submitted", "") + ": " + c.querySelector("p").textContent).sort()`), ["u2: by u2", "u2: by u2", "you: by u1"], "labelled: your own as 'you', the other's by id");
    assert.equal(await ev(`document.querySelectorAll(".cmt").length`), 3, "the batch without a marker is not shown");
    await ev(`__db.put("review/b2", { status: "submitted", count: 1, author: "u2", at: 2, tips: {} })`);
    await until(`document.querySelectorAll(".cmt.sent").length === 4`, "the marker commits the second batch");

    // ---- anchors: a republish changed the tips; a comment whose line text is still in its file moves with it, one whose line is gone is outdated, never dropped
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    // rows of A1's whole diff by what they say: a unique line of a file on one side (so "moved" means something), a removed one, and one hidden in a gap
    const pick = await ev(`(() => { const all = [...document.querySelectorAll("#A1-all .row[data-line]")], t = r => r.querySelector("pre").textContent, same = r => all.filter(x => x.dataset.path === r.dataset.path && x.dataset.side === r.dataset.side && t(x) === t(r)).length;
      const ok = r => t(r).trim().length > 8 && same(r) === 1, add = all.filter(r => r.classList.contains("a") && ok(r)), del = all.find(r => r.classList.contains("d") && ok(r)), gap = all.find(r => r.closest(".gaprows[hidden]") && ok(r));
      return { moved: add[0].id, two: add[1].id, del: del.id, gap: gap.id, path: add[0].dataset.path }; })()`);
    const mk = (id, who, extra = {}) => ev(`(r => __db.put("review/bx/comments/${id}", { node: "A1", commit: null, tip: "old-tip", path: r.dataset.path, side: r.dataset.side, line: +r.dataset.line, text: r.querySelector("pre").textContent, key: "k", body: ${q("body " + id)}, batch: "bx", author: "u2", at: ${id.length} + ${Object.keys(extra).length}, ...${q(extra)} }))(document.getElementById(${q(who)}))`);
    await mk("moved", pick.moved, { line: 900 });   // the line number is long out of date: the text is found where it now is
    await mk("two1", pick.two); await mk("two2", pick.two);   // two comments on one line
    await mk("olddel", pick.del);   // on a removed line, so the old side
    await mk("hidden", pick.gap);   // on an unchanged line inside a gap that is folded
    const edited = await ev(`document.getElementById(${q(pick.two)}).querySelector("pre").textContent`);
    await mk("edited", pick.two, { text: edited + " (as it used to be)" });
    await mk("nofile", pick.two, { path: "no/such/file.py", text: "def gone(): pass" });
    await mk("wrongside", pick.two, { side: "old" });   // the text is in the file, but on the other side
    await ev(`__db.put("review/bx", { status: "submitted", count: 8, author: "u2", at: 1, tips: { A1: "old-tip" } })`);
    await until(`document.querySelectorAll(".cmt").length === 8`, "all eight comments shown somewhere");
    const under = id => ev(`[...(document.getElementById(${q(id)}).nextElementSibling?.classList.contains("cmts") ? document.getElementById(${q(id)}).nextElementSibling.querySelectorAll(".cmt p") : [])].map(p => p.textContent)`);
    assert.deepEqual(await under(pick.moved), ["body moved"], "a comment on a moved line re-anchors to where its text now is");
    assert.deepEqual((await under(pick.two)).sort(), ["body two1", "body two2"], "two comments on one line share it; an edited, a wrong-side and a deleted-file comment do not land here");
    assert.deepEqual(await under(pick.del), ["body olddel"], "a comment on a removed line stays on the old side");
    assert.deepEqual(await under(pick.gap), ["body hidden"]);
    assert.equal(await ev(`document.getElementById(${q(pick.gap)}).checkVisibility()`), true, "a comment inside a folded gap opens the gap");
    assert.equal(await ev(`document.getElementById("outdated").hidden`), false);
    assert.equal(await text("#outdated h3"), "Outdated comments");
    const lost = await ev(`[...document.querySelectorAll("#outdated .cmt")].map(c => [c.querySelector("p").textContent, c.querySelector("blockquote code:first-child").textContent, c.querySelector(".quote").textContent])`);
    assert.deepEqual(lost.map(l => l[0]).sort(), ["body edited", "body nofile", "body wrongside"], "exactly the three whose line is gone are outdated");
    assert.deepEqual(lost.find(l => l[0] === "body edited").slice(1), [`${await ev(`document.getElementById(${q(pick.two)}).dataset.path`)}:${await ev(`+document.getElementById(${q(pick.two)}).dataset.line`)} (new)`, edited + " (as it used to be)"], "the box quotes the original line and where it was");
    assert.deepEqual(lost.find(l => l[0] === "body nofile").slice(1), ["no/such/file.py:" + await ev(`+document.getElementById(${q(pick.two)}).dataset.line`) + " (new)", "def gone(): pass"]);
    // a comment on a commit's diff stays with that commit; one of a commit that is gone from the branch is outdated, not dropped
    const sha = await ev(`JSON.parse(document.getElementById("data").textContent).nodes.find(n => n.id === "A1").commits[0].sha`);
    const crow = await ev(`document.querySelector('.diffset[data-commit="${sha}"] .row[data-side="new"]').id`);
    await ev(`(r => __db.put("review/bx/comments/oncommit", { node: "A1", commit: ${q(sha)}, tip: ${q(sha)}, path: r.dataset.path, side: "new", line: +r.dataset.line, text: r.querySelector("pre").textContent, key: "k", body: "on a commit", batch: "bx", author: "u2", at: 50 }))(document.getElementById(${q(crow)}))`);
    await ev(`__db.put("review/bx/comments/gonecommit", { node: "A1", commit: "deadbeefdead", tip: "deadbeefdead", path: "x.py", side: "new", line: 1, text: "x", key: "k", body: "on a rebased-away commit", batch: "bx", author: "u2", at: 51 })`);
    await until(`document.querySelectorAll(".cmt").length === 10`, "the two commit comments");
    assert.equal(await ev(`document.getElementById(${q(crow)}).nextElementSibling.querySelector("p")?.textContent`), "on a commit");
    assert.ok((await ev(`[...document.querySelectorAll("#outdated .cmt p")].map(p => p.textContent)`)).includes("on a rebased-away commit"));
    // another node shown: this node's comments are not in the page, and come back with it
    await click("#book-A2"); await until(`document.querySelector("section.node").id === "node-A2"`, "A2 shown");
    assert.equal(await ev(`document.querySelectorAll(".cmt").length`), 0); assert.equal(await ev(`document.getElementById("outdated").hidden`), true);
    await click("#book-A1"); await until(`document.querySelectorAll(".cmt").length === 10`, "A1's comments are back");

    // ---- the hot snapshot: composer text typed and not saved survives a republish; drafts come from the db, not the snapshot
    const seedDraft = { "data/users/u1/lists/drafts/kept": { node: "A1", commit: null, tip: "t", path: pick.path, side: "new", line: 1, text: "x", key: "k", body: "from the db", author: "u1", at: 1 } };
    await fresh({ hot: true, seed: seedDraft }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    const row0 = await rowId("a", 3);
    await click(`#${row0} button.add`); await until(`document.querySelector(".composer textarea")`, "composer");
    await type(".composer textarea", "typed, not saved");
    const snap = await ev(`__db.snap()`);
    assert.equal(snap.compose.body, "typed, not saved"); assert.equal(snap.compose.node, "A1");
    assert.deepEqual(Object.keys(snap).sort(), ["compose", "open", "scheme", "sel", "theme"], "the snapshot has the composer and no drafts: those come from the db");
    assert.deepEqual(await log(), [], "typing writes nothing");
    await fresh({ hot: true, seed: seedDraft, hotData: snap });   // the republish: a new page, handed the saved state
    await until(`document.querySelector(".composer textarea")`, "the composer is back");
    assert.equal(await ev(`document.querySelector(".composer textarea").value`), "typed, not saved");
    assert.equal(await ev(`document.getElementById(${q(row0)}).nextElementSibling.classList.contains("composer")`), true, "under the same line");
    assert.equal(await ev(`document.querySelector(".composer .save").disabled`), false);
    assert.equal(await ev(`document.activeElement === document.querySelector(".composer textarea")`), false, "a restored composer does not take focus");
    await until(`document.getElementById("count").textContent === "1 comment, not submitted (a comment is typed but not saved)"`, "the db's draft");
    assert.equal(await ev(`document.querySelector(".cmt.draft p")?.textContent`), "from the db");
    // an old snapshot or a hand-made one cannot put junk in the composer
    await fresh({ hot: true, hotData: { sel: "A1", compose: { node: 5, side: "left", body: {} } } });
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 0);

    // ---- awkward: a very long comment stays inside its card and the page; a moved-code row and a commit's row take comments; another theme
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "x".repeat(3500) + " " + "y".repeat(300));
    const fit = await ev(`(c => ({ card: c.scrollWidth <= c.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth, inBox: c.getBoundingClientRect().right <= c.closest(".file").getBoundingClientRect().right + 1 }))(document.querySelector(".cmt"))`);
    assert.deepEqual(fit, { card: true, page: true, inBox: true }, "a long comment wraps inside its card");
    // a composer with text is not replaced by a click on another + or on Edit: that would lose the text
    const own = await rowId("a", 0), other = await rowId("a", 1);
    await click(`#${other} button.add`); await until(`document.querySelector(".composer textarea")`, "a composer to keep");
    await type(".composer textarea", "do not lose me");
    await click(`#${own} button.add`);
    assert.equal(await ev(`document.querySelector(".composer textarea").value`), "do not lose me");
    assert.equal(await ev(`document.getElementById(${q(other)}).nextElementSibling.classList.contains("composer")`), true, "it stays under its own line");
    await click(".cmt.draft .edit");
    assert.equal(await ev(`document.querySelector(".composer textarea").value`), "do not lose me", "Edit does not replace it either");
    await click(".composer .cancel"); await until(`!document.querySelector(".composer")`, "cancelled");
    await ev(`(s => { s.value = "ocean"; s.dispatchEvent(new Event("change")); })(document.getElementById("theme"))`);
    await draft("d", 0, "In another theme.");
    assert.equal(await ev(`document.querySelectorAll(".cmt.draft").length`), 2, "a comment made while another theme is on");
    await ev(`(s => { s.value = "library"; s.dispatchEvent(new Event("change")); })(document.getElementById("theme"))`);
    let moved = null;
    for (const n of ["A1", "A2", "B1", "C1"]) { await click(`#book-${n}`); await until(`document.querySelector("section.node").id === "node-${n}"`, n); if (await ev(`!!document.querySelector(".diffset .row.m")`)) { moved = n; break; } }
    assert.ok(moved, "a node with moved code");
    const mrow = await ev(`document.querySelector(".diffset .row.m").id`), mside = await ev(`document.getElementById(${q(mrow)}).dataset.side`);
    await click(`#${mrow} button.add`); await until(`document.querySelector(".composer textarea")`, "composer on a moved row");
    await type(".composer textarea", "On moved code."); await click(".composer .save");
    await until(`document.getElementById(${q(mrow)}).nextElementSibling?.classList.contains("cmts")`, "a card under the moved row");
    assert.equal(Object.values(await docs(DRAFTS)).at(-1).side, mside);
    assert.equal(await ev(`document.documentElement.scrollWidth <= innerWidth`), true);
    await click(`#book-A1`); await until(`document.querySelector("section.node").id === "node-A1"`, "back to A1");
    const open = await ev(`(d => { d.open = true; return d.id; })(document.querySelector(".commits details"))`);
    const crow2 = await ev(`document.querySelector("#" + CSS.escape(${q(open)}) + " .row.a").id`);
    await click(`#${crow2} button.add`); await until(`document.querySelector(".composer textarea")`, "composer in a commit's diff");
    await type(".composer textarea", "On a commit."); await click(".composer .save");
    await until(`document.getElementById(${q(crow2)}).nextElementSibling?.classList.contains("cmts")`, "a card under the commit's row");
    assert.ok(Object.values(await docs(DRAFTS)).some(d => d.commit && d.commit === d.tip && d.body === "On a commit."), "a commit's comment records the commit, and its sha as the tip");

    // ---- the + is a real button: reached and pressed from the keyboard alone (real key events, not a scripted click)
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    const key = (k, code, vk) => Promise.all(["keyDown", "keyUp"].map(type => b.cmd("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "keyDown" && k === "Enter" ? { text: "\r" } : {}) })));
    await ev(`${ROW("a", 0)}.querySelector("button.add").focus()`);
    assert.equal(await ev(`document.activeElement === ${ROW("a", 0)}.querySelector("button.add")`), true);
    await key("Enter", "Enter", 13);
    await until(`document.querySelector(".composer textarea")`, "Enter on a focused + opens the composer");
    assert.equal(await ev(`document.activeElement === document.querySelector(".composer textarea")`), true, "and the cursor is in it");
    await b.cmd("Input.insertText", { text: "typed with the keyboard" });
    await key("Tab", "Tab", 9); await key("Enter", "Enter", 13);   // Tab to Save draft, Enter presses it
    await until(`document.querySelector(".cmt.draft")`, "a draft saved from the keyboard");
    assert.deepEqual((await draftsOf()).map(d => d.body), ["typed with the keyboard"]);


    // ---- what a row says is data, never markup: a megabyte of hostile text in every field the page reads shows as text, runs nothing, and makes no element
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await ev(`window.__EVIL = ${q('</script><img src=x onerror=window.__pwn=1>"><svg onload=window.__pwn=2>\'&')}; window.__BIG = __EVIL.repeat(Math.ceil(1e6 / __EVIL.length)); window.__BIGID = __BIG.replaceAll("/", ""); window.__ODD = "~:@+._-".repeat(28)`);
    const real = await ev(`(r => ({ id: r.id, path: r.dataset.path, side: r.dataset.side, line: +r.dataset.line, text: r.querySelector("pre").textContent }))(${ROW("a", 0)})`);
    // one row per field, each field a megabyte of markup; `bad` rows are of the wrong shape and must not show; `field` is what the placed card shows literally
    const hostile = (id, field, bad) => ev(`__db.put("review/hx/comments/${id}", { node: "A1", commit: null, tip: "t", path: ${q(real.path)}, side: "new", line: ${real.line}, text: ${q(real.text)}, key: "k", body: "ok", batch: "hx", author: "u2", at: 5, ${field}: __BIG })`);
    for (const f of ["body", "text", "path", "author", "key", "tip", "batch", "commit"]) await hostile("f_" + f, f);   // a commit that is not there: outdated
    for (const f of ["side", "line", "at"]) await hostile("bad_" + f, f);   // the wrong type or value for its field: ignored
    await ev(`__db.put("review/hx/comments/" + __BIGID, { node: "A1", commit: null, tip: "t", path: ${q(real.path)}, side: "new", line: ${real.line}, text: ${q(real.text)}, key: "k", body: "a hostile doc id", batch: "hx", author: "u2", at: 5 })`);
    await ev(`__db.put("review/hx", { status: "submitted", count: 12, author: "u2", at: 5, tips: {} })`);
    await ev(`__db.put("review/" + __ODD, { status: "submitted", count: 1, author: "u2", at: 6, tips: {} })`);   // the oddest batch id a path may hold: the page makes a path of it
    await ev(`__db.put("review/" + __ODD + "/comments/c", { node: "A1", commit: null, tip: "t", path: ${q(real.path)}, side: "new", line: ${real.line}, text: ${q(real.text)}, key: "k", body: "in an odd batch", batch: "x", author: "u2", at: 7 })`);
    await ev(`__db.put("review/zz", { status: __BIG, count: 1, at: 9 })`);   // a hostile status: not "submitted", so not shown
    await ev(`__db.put("data/users/u1/lists/drafts/" + __BIGID + "d", { node: "A1", commit: null, tip: "t", path: __BIG, side: "new", line: 1, text: __BIG, key: "k", body: __BIG, author: "u1", at: 6 })`);
    await until(`document.querySelectorAll(".cmt").length === 11`, "the eleven well-formed comments (8 fields, hostile doc id, odd batch id, hostile draft)", 20000);
    assert.equal(await ev(`window.__pwn`), undefined, "no handler of a row ran");
    assert.equal(await ev(`document.querySelectorAll(".cmts img,.cmts svg,.cmts script,#outdated img,#outdated svg,#outdated script,.composer img,.composer svg,.composer script,#batch img,#batch svg,#batch script").length`), 0, "no element came out of any of them");
    assert.equal(await ev(`[...document.querySelectorAll(".cmt")].every(c => c.querySelectorAll("*").length < 20)`), true, "a card has only its own few elements");
    assert.equal(await ev(`[...document.querySelectorAll(".cmt p")].filter(p => p.textContent === __BIG).length`), 2, "a megabyte body (a shared row and a draft) is shown as exactly that text");
    assert.equal(await ev(`[...document.querySelectorAll(".cmt .who")].filter(w => w.textContent.includes(__BIG)).length`), 1, "and an author");
    assert.equal(await ev(`[...document.querySelectorAll("#outdated .quote")].filter(q => q.textContent === __BIG).length`), 2, "and the quoted line (of the text row and of the hostile draft)");
    assert.equal(await ev(`[...document.querySelectorAll(".cmt")].some(c => c.dataset.id === __BIGID)`), true, "a hostile doc id is kept as text in an attribute");
    assert.match(await text("#note"), /^3 rows .*unexpected shape/, "the three rows of the wrong shape are not shown, and the reader is told");
    await click(".cmt.draft .edit"); await until(`document.querySelector(".composer")`, "the hostile draft opens to edit", 20000);
    assert.equal(await ev(`document.querySelectorAll(".composer img,.composer svg,.composer script").length`), 0);
    assert.equal(await ev(`document.querySelector(".composer .where").textContent.includes(__BIG)`), true);
    assert.equal(await ev(`window.__pwn`), undefined); await click(".composer .cancel");
    await draft("d", 0, "A save later."); assert.match(await text("#note"), /^3 rows/, "a successful save does not wipe the note");

    // ---- Edit, Delete and Submit do not race: nothing changes under a running Submit, and a draft being edited is not sent as it was
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "First wording."); await draft("d", 0, "Other draft.");
    await ev(`__db.slow("^review/", 150)`);
    await click("#submit");
    await click(".cmt.draft .edit"); await click(".cmt.draft:last-child .del");
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 0, "Edit does nothing while a Submit runs");
    assert.match(await text("#err"), /submit is running/);
    await until(`document.getElementById("count").textContent.startsWith("No drafts")`, "the submit finished");
    assert.equal(await text("#err"), "", "the 'a submit is running' message goes away when it has");
    const wlog = await ev(`__db.log.map(w => w.op + " " + w.path)`), markerAt = wlog.findIndex(w => /^set review\/[^/]+$/.test(w));
    assert.ok(markerAt > 0 && !wlog.slice(0, markerAt).some(w => w.startsWith("delete ")), "no draft was deleted before the markerAt was written: the Delete during the Submit did nothing: " + wlog.join(" | "));
    assert.deepEqual(Object.values(await docs("review/")).filter(d => d.batch).map(d => d.body).sort(), ["First wording.", "Other draft."], "both comments were sent as they were; the delete did not remove one");
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "Old text."); await click(".cmt.draft .edit"); await until(`document.querySelector(".composer textarea")`, "editing");
    await type(".composer textarea", "New text, not saved yet");
    assert.equal(await ev(`document.getElementById("submit").disabled`), true, "Submit waits while a draft is open in Edit");
    assert.match(await text("#count"), /finish the edit first/);
    await click(".composer .cancel"); assert.equal(await ev(`document.getElementById("submit").disabled`), false);

    // a save that takes time: the composer holds still (no typing, no Cancel, no second Save), and Submit waits until the draft has landed
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "Saved before."); await ev(`__db.slow("^data/", 600)`);
    await click(".cmt.draft .edit"); await until(`document.querySelector(".composer textarea")`, "editing");
    await type(".composer textarea", "part one"); await click(".composer .save"); await sleep(100);
    assert.deepEqual(await ev(`[document.querySelector(".composer .cancel").disabled, document.querySelector(".composer textarea").readOnly, document.querySelector(".composer .save").disabled]`), [true, true, true], "while saving: no Cancel, no typing, no second Save");
    await ev(`document.querySelector(".composer .cancel").click()`);
    assert.equal(await ev(`document.querySelectorAll(".composer").length`), 1, "a Cancel while saving does nothing");
    assert.match(await text("#count"), /saving/); assert.equal(await ev(`document.getElementById("submit").disabled`), true);
    await until(`!document.querySelector(".composer")`, "the save lands", 3000);
    assert.equal(await ev(`document.querySelector(".cmt.draft p").textContent`), "part one"); assert.equal(await ev(`document.getElementById("submit").disabled`), false, "and then Submit is on again");
    await draft("d", 0, "Second."); await click(".cmt.draft .del"); await sleep(100);
    assert.equal(await ev(`document.getElementById("submit").disabled`), true, "a Delete that has not landed also holds Submit");
    await until(`!document.getElementById("submit").disabled`, "Delete lands", 3000);

    // the db answers the Submit's writes before it sends the snapshots that show them (600 ms later): the sent drafts are not offered for a second Submit meanwhile
    await fresh({ snapshotLag: 600 }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "Sent once."); await sleep(800); await click("#submit");
    await until(`__db.log.some(w => w.op === "delete")`, "the Submit has written its marker and dropped the draft", 4000); await sleep(150);   // the snapshots of the landed writes are still 450 ms away
    assert.deepEqual(await ev(`[...document.querySelectorAll(".cmt")].map(c => c.className + ": " + c.querySelector("p").textContent)`), ["cmt sent: Sent once."], "and the page shows the comment as submitted, once, though no snapshot has it yet");
    assert.equal(await text("#count"), "No drafts, nothing to submit"); assert.equal(await ev(`document.getElementById("submit").disabled`), true, "nothing to submit again before the snapshots catch up");
    await ev(`document.getElementById("submit").click()`); await sleep(1500);
    assert.equal(Object.keys(await docs("review/")).filter(k => /^review\/[^/]+$/.test(k)).length, 1, "one batch");
    assert.equal(await ev(`document.querySelectorAll(".cmt.sent").length + "/" + document.querySelectorAll(".cmt.draft").length`), "1/0");

    // a draft's write without an answer in time (20 s, here 300 ms): Submit waits for it, so an older text, or a deleted draft, is never sent
    const NOANSWER = "No answer yet from the database: it may or may not ", WAITS = ". Submit waits for it; reload the page to check.", held = () => ev(`[document.getElementById("submit").disabled, /Submit waits: no answer yet/.test(document.getElementById("count").textContent), document.getElementById("err").textContent]`);
    const unanswered = async (change, after = "") => { await fresh({ snapshotLag: 400 }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle"); await draft("a", 0, "First text."); await sleep(900); await ev(`(t => { window.setTimeout = (f, ms, ...a) => t(f, ms === 20000 ? 300 : ms === 1200 ? window.slowFor ?? ms : ms, ...a); })(setTimeout); __db.slow("^data/", 1200); ${after}`); await change(); await sleep(600); };
    const edit = async () => { await click(".cmt .edit"); await until(`document.querySelector(".composer textarea")`, "editing"); await type(".composer textarea", "Second text."); await click(".composer .save"); };
    await unanswered(edit); assert.deepEqual(await held(), [true, true, NOANSWER + "save the draft" + WAITS]);
    await click(".composer .cancel"); assert.deepEqual((await held()).slice(0, 2), [true, true], "the edit is cancelled, but its write is still out");
    await until(`!document.getElementById("submit").disabled`, "Submit on once the edit is in"); assert.deepEqual(await held(), [false, false, ""]);
    await click("#submit"); await sleep(1700); assert.deepEqual(Object.values(await docs("review/")).filter(d => d.body).map(d => d.body), ["Second text."], "the last text saved is what is sent");
    await unanswered(edit); await ev(`window.slowFor = 0`); await type(".composer textarea", "Third text."); await click(".composer .save"); await sleep(3600);
    assert.deepEqual([await text(".cmt.draft p"), (await held())[0]], ["Second text.", true], "an older save that lands after a newer one is not sent: Submit stays off, and the page says to reload");
    await unanswered(() => click(".cmt .del")); assert.deepEqual(await held(), [true, true, NOANSWER + "delete the draft" + WAITS]);
    await sleep(900); assert.deepEqual([await ev(`document.querySelectorAll(".cmt").length`), (await held())[2]], [0, ""], "the deletion is in");
    await unanswered(edit, `__db.failWrite(1)`); await sleep(900); await click(".composer .cancel"); assert.deepEqual(await held(), [false, false, "Could not save the draft: stub: write refused"], "refused in the end");

    // a marker write that takes seconds: the page waits (no second batch, nothing changes under it), and says nothing failed
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "Slow marker."); await ev(`__db.slow("^review/[^/]+$", 16000)`);
    await click("#submit"); await sleep(400);
    assert.deepEqual([await ev(`document.getElementById("submit").disabled`), await text("#err")], [true, ""], "busy, with nothing reported as failed");
    await click(".cmt.draft .edit"); assert.equal(await ev(`document.querySelectorAll(".composer").length`), 0);
    await until(`document.getElementById("err").textContent.startsWith("Still waiting")`, "the 15 s note", 16000);
    assert.match(await text("#err"), /drafts are saved and stay until it does/); assert.equal(Object.keys(await docs(DRAFTS)).length, 1, "the draft is still in the db while the marker is out"); assert.equal(await ev(`document.getElementById("submit").disabled`), true, "and Submit is not offered again");
    await until(`document.querySelector(".cmt.sent")`, "the slow marker lands", 6000);
    assert.equal(await text("#err"), "", "and the note goes");
    assert.equal(Object.keys(await docs("review/")).filter(k => /^review\/[^/]+$/.test(k)).length, 1, "one batch");

    // ---- a Submit looks submitted only once its marker is in: a slow, a refused, and a landed one whose answer was lost (with and without hasPendingWrites in the snapshots)
    const MARKER = "^review/[^/]+$", badges = () => ev(`[...document.querySelectorAll(".cmt")].map(c => c.querySelector(".badge").textContent)`);
    for (const opts of [{}, { noPending: true }, { refusalLag: 300 }, { noPending: true, refusalLag: 300 }]) {
      await fresh(opts); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await draft("a", 0, "One."); await ev(`__db.slow(${q(MARKER)}, 700); __db.failWrite(1, "invalid_argument", ${q(MARKER)})`); await click("#submit"); await sleep(400);
      assert.deepEqual([await text("#count"), await badges(), await leave(), await ev(`document.getElementById("submit").disabled`)], ["1 comment, submitting...", ["Draft"], true, true], "the marker is still out: submitting, a draft, and leaving warns");
      await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the refusal", 4000); await sleep(200);
      assert.deepEqual([await text("#count"), await badges(), await leave(), await ev(`document.getElementById("submit").disabled`)], ["1 comment, not submitted", ["Draft"], true, false], "refused: still a draft, and Submit is on");
      assert.match(await text("#err"), /write refused/); assert.equal((await draftsOf()).length, 1);
      await click("#submit"); await until(`document.querySelector(".cmt.sent")`, "sent the second time", 4000); await until(`document.getElementById("count").textContent.startsWith("No drafts")`, "no draft left"); assert.equal(await text("#err"), ""); assert.equal(await leave(), false);
      await fresh(opts); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)})`); await click("#submit");
      if (opts.noPending) {   // the list cannot say that it landed: a failure, and Submit again is the same batch, answered
        await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "no way to tell", 13000); assert.deepEqual([await badges(), (await draftsOf()).length], [["Draft"], 1]);
        await click("#submit"); await until(`document.querySelector(".cmt.sent") && !Object.keys(__db.docs(${q(DRAFTS)})).length`, "sent, and the draft deleted");
        assert.deepEqual([await text("#err"), await badges(), Object.keys(await docs("review/")).length], ["", ["Submitted"], 2]); continue;
      }
      await until(`document.querySelector(".cmt.sent")`, "it landed, so it shows as submitted, without a reload"); await until(`!document.getElementById("count").textContent.includes("submitting")`, "the Submit is over"); await sleep(200);
      assert.deepEqual([await text("#count"), await text("#err"), await badges(), (await draftsOf()).length], ["No drafts, nothing to submit", "Submitted, but the database's answer was lost. Reload to check.", ["Submitted"], 1], "its draft stays in the db, hidden");
    }
    // it lands only after the error, when the list read back did not have it: a failure, which the page takes back
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)}, 800)`); await click("#submit");
    await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the error"); assert.deepEqual(await badges(), ["Draft"]);
    await until(`document.querySelector(".cmt.sent")`, "it lands"); assert.deepEqual([await text("#err"), await badges(), await leave()], ["", ["Submitted"], false], "submitted, and the error goes");
    // the read that would tell gets no answer in 10 s: it is a failure, until a list of markers shows the batch
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)}); __db.hangRead("^review$")`); await click("#submit");
    await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "no way to tell", 13000); assert.deepEqual(await badges(), ["Draft"]);
    await ev(`__db.hangRead(null)`); await click("#retry"); await until(`document.querySelector(".cmt.sent")`, "Retry finds it"); assert.deepEqual([await text("#err"), await badges(), await leave()], ["", ["Submitted"], false], "and the error goes");

    // ---- a lost answer: the drafts stay in the db, since only the marker's own answer makes it safe to delete them. A reload shows which it was
    const LOST = "Submitted, but the database's answer was lost. Reload to check.", state = async () => [await text("#count"), (await badges()).sort(), await ev(`document.getElementById("submit").disabled`)];
    const reword = async to => { await click(".cmt.draft .edit"); await until(`document.querySelector(".composer textarea")`, "editing"); await type(".composer textarea", to); await click(".composer .save"); await until(`!document.querySelector(".composer")`, "reworded"); };
    const elsewhere = to => ev(`(([p, d]) => __db.put(p, { ...d, body: ${q(to)}, at: d.at + 1 }))(Object.entries(__db.docs(${q(DRAFTS)}))[0])`);   // another tab's edit of the first draft
    const rowsOf = async () => Object.entries(await docs("review/")).filter(([p]) => p.includes("/comments/")).map(([p, d]) => [p.split("/").at(-1), d.body]);
    for (const landed of [true, false]) {
      await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await draft("a", 0, "One."); await draft("a", 1, "Two."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)})`); await click("#submit"); await until(`document.getElementById("err").textContent === ${q(LOST)}`, "the note");
      const seed = await docs(""); assert.equal((await draftsOf()).length, 2);
      if (!landed) for (const k of Object.keys(seed)) if (/^review\/[^/]+$/.test(k)) delete seed[k];
      await fresh({ seed }); await until(landed ? `document.querySelectorAll(".cmt.sent").length === 2` : `document.querySelectorAll(".cmt.draft").length === 2`, "the reload"); await sleep(200);
      assert.deepEqual(await state(), landed ? ["No drafts, nothing to submit", ["Submitted", "Submitted"], true] : ["2 comments, not submitted", ["Draft", "Draft"], false], landed ? "the marker is there: the leftovers are not offered" : "the marker is not there: the drafts are back");
      if (landed) { await draft("a", 2, "Three."); await click("#submit"); await until(`document.querySelectorAll(".cmt.sent").length === 3`, "the next Submit"); assert.deepEqual((await rowsOf()).map(r => r[1]).sort(), ["One.", "Three.", "Two."], "and it does not send them again"); }
    }
    // before the reload: a leftover that another tab rewords is a new draft, sent under a row id of its own (the agent applies a row id once)
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)})`); await click("#submit"); await until(`document.getElementById("err").textContent === ${q(LOST)}`, "the note");
    await elsewhere("Two."); await until(`document.querySelector(".cmt.draft p")?.textContent === "Two."`, "the new wording is a draft"); assert.deepEqual(await state(), ["1 comment, not submitted", ["Draft", "Submitted"], false]);
    await click("#submit"); await until(`document.querySelectorAll(".cmt.sent").length === 2`, "sent too"); await until(`!Object.keys(__db.docs(${q(DRAFTS)})).length`, "and answered, so deleted");
    assert.deepEqual((await rowsOf()).map(r => r[1]).sort(), ["One.", "Two."]); assert.equal(new Set((await rowsOf()).map(r => r[0])).size, 2, "two row ids");
    // another tab's rewording that comes while the Submit is out is neither deleted with the sent draft nor hidden
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await ev(`__db.slow(${q(MARKER)}, 500)`); await click("#submit"); await sleep(250); await elsewhere("Two.");
    await until(`document.querySelector(".cmt.sent")`, "sent"); await until(`document.querySelector(".cmt.draft p")?.textContent === "Two."`, "the new wording"); await sleep(300); assert.deepEqual((await draftsOf()).map(d => d.body), ["Two."]);
    // reworded here after an error, and then the first marker lands after all: the new wording stays a draft
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)}, 1200)`); await click("#submit"); await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the error");
    await reword("Two."); await until(`document.querySelector(".cmt.sent p")?.textContent === "One."`, "the first marker lands"); assert.equal(await ev(`document.querySelector(".cmt.draft p")?.textContent`), "Two."); assert.deepEqual(await state(), ["1 comment, not submitted", ["Draft", "Submitted"], false]);
    await click("#submit"); await until(`document.querySelectorAll(".cmt.sent").length === 2`, "sent too"); assert.equal(new Set((await rowsOf()).map(r => r[0])).size, 2, "two row ids");
    // the same, with a reload in between, the first marker in the db or not: the draft is the new wording, once
    for (const landed of [true, false]) {
      await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await draft("a", 0, "One."); await ev(`__db.failAfter(1, "timeout", ${q(MARKER)}, 1200)`); await click("#submit"); await until(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the error"); await reword("Two.");
      if (landed) await until(`document.querySelector(".cmt.sent")`, "the first marker lands"); const seed = await docs(""); assert.equal(Object.keys(seed).some(k => /^review\/[^/]+$/.test(k)), landed);
      await fresh({ seed }); await until(`document.querySelectorAll(".cmt").length === ${landed ? 2 : 1}`, "the reload"); await sleep(200);
      assert.deepEqual(await state(), ["1 comment, not submitted", landed ? ["Draft", "Submitted"] : ["Draft"], false]); assert.equal(await ev(`document.querySelector(".cmt.draft p").textContent`), "Two.");
      await click("#submit"); await until(`document.querySelectorAll(".cmt.sent").length === ${landed ? 2 : 1} && !document.querySelector(".cmt.draft")`, "sent");
    }
    // reworded twice before a Submit, with snapshots that come late: no older wording comes back as a draft
    await fresh({ snapshotLag: 600 }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "One."); await reword("Two."); await reword("Three."); await click("#submit"); await until(`document.querySelector(".cmt.sent")`, "sent"); let back_ = 0; for (let i = 0; i < 30; i++) { back_ += await ev(`document.querySelectorAll(".cmt.draft").length`); await sleep(50); }
    assert.equal(back_, 0); assert.deepEqual([(await rowsOf()).map(r => r[1]), await draftsOf()], [["Three."], []]);

    // ---- after Submit the drafts are deleted one at a time; one the service was too busy for is tried once more
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    for (let i = 0; i < 3; i++) await draft("a", i, "c" + i);
    await ev(`__db.slow("lists/drafts", 80); __db.failWrite(2, "resource_exhausted", "lists/drafts"); window.__most = 0; window.__iv = setInterval(() => { __most = Math.max(__most, __db.inflight()); }, 5); document.getElementById("submit").click()`);
    await until(`!Object.keys(__db.docs(${q(DRAFTS)})).length`, "every draft deleted, the refused one too", 5000); assert.equal(await ev(`clearInterval(__iv), __most`), 1, "never two writes at once");
    // a database that stops answering then does not keep the page busy for 20 s per draft: the first delete without an answer is the last
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    for (let i = 0; i < 2; i++) await draft("a", i, "c" + i);
    await ev(`__db.slow(Object.keys(__db.docs(${q(DRAFTS)})).join("|"), 60000)`); await click("#submit"); await until(`document.querySelectorAll(".cmt.sent").length === 2`, "both sent");
    await draft("a", 2, "The next one."); assert.equal(await ev(`document.getElementById("submit").disabled`), true, "the Submit is still deleting its drafts");
    await until(`!document.getElementById("submit").disabled`, "the Submit is over", 25000); assert.equal(await text("#count"), "1 comment, not submitted");

    // ---- the drafts list ends with an error: nothing vanishes or comes back, Submit is off, and the page says to reload; a later save does not clear that
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await draft("a", 0, "Before."); await draft("d", 0, "Deleted later."); await ev(`__db.endRead("lists/drafts$")`); await sleep(100);
    const ended = async () => { assert.match(await text("#count"), /^Your drafts stopped updating: reload the page\./); assert.equal(await ev(`document.getElementById("submit").disabled`), true); };
    await ended(); await draft("a", 1, "After."); await click(".cmt.draft .del"); await sleep(3500);
    await ended(); assert.equal(await text("#err"), ""); assert.equal((await draftsOf()).length, 2);
    assert.deepEqual((await ev(`[...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent)`)).sort(), (await draftsOf()).map(d => d.body).sort(), "past the 3 s of an acknowledgement the page still shows what the db holds");

    // ---- a composer with text on another node: + takes you to it; one whose node is gone is dropped, so + never goes dead
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "keep me");
    await click("#book-A2"); await until(`document.querySelector("section.node").id === "node-A2"`, "A2");
    await click(`section.node .row button.add`);
    await until(`document.querySelector("section.node").id === "node-A1"`, "taken back to the composer's node");
    assert.equal(await ev(`document.querySelector(".composer textarea").value`), "keep me");
    await fresh({ hot: true, hotData: { sel: "A1", compose: { node: "ZZ", commit: null, tip: "t", path: "x", side: "new", line: 1, text: "x", body: "gone node", edit: null } } });
    await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "a + that works after a restored composer of a node that is gone");

    // ---- another tab deletes or rewords the only draft: this page follows, in either order of the db's answer and its snapshot (the answer's acknowledgement ends)
    for (const [mode, opts] of [["snapshot before the answer", {}], ["answer before the snapshot", { snapshotLag: 300 }]]) {
      await fresh(opts); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await draft("a", 0, "The only draft."); await sleep(600);
      const path1 = Object.keys(await docs(DRAFTS))[0];
      await elsewhere("Reworded elsewhere.");
      await until(`document.querySelector(".cmt.draft p")?.textContent === "Reworded elsewhere."`, mode + ": the rewording from the other tab", 6000);
      await ev(`__db.remove(${q(path1)})`);
      await until(`document.querySelectorAll(".cmt").length === 0 && document.getElementById("count").textContent.startsWith("No drafts")`, mode + ": the deletion in the other tab", 6000);
      assert.equal(await ev(`document.getElementById("submit").disabled`), true, mode + ": nothing to send");
    }

    // ---- a save whose answer was lost (it landed after all), pressed again, is still one draft
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await ev(`__db.failAfter(1)`);
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "Once.");
    await click(".composer .save"); await until(`document.getElementById("err").textContent.startsWith("Could not save")`, "the lost answer is reported");
    assert.equal((await draftsOf()).length, 1, "the first write did land");
    await click(".composer .save"); await until(`!document.querySelector(".composer")`, "saved again"); await sleep(200);
    assert.deepEqual((await draftsOf()).map(d => d.body), ["Once."], "the second Save wrote the same draft, not another");

    // ---- a slow save does not pull the reader back: the page does not scroll when the answer comes, and focus the reader moved elsewhere stays there
    for (const moveFocus of [false, true]) {
      await fresh({}, 900); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
      await ev(`__db.slow("^data/", 700)`);
      const rid2 = await rowId("a", 0);
      await click(`#${rid2} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "Slow one.");
      await click(".composer .save");
      if (moveFocus) await ev(`document.getElementById("theme").focus()`);
      await ev(`window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })`);
      const y0 = await ev(`scrollY`); assert.ok(y0 > 500, "the page is long enough to scroll: " + y0);
      await until(`!document.querySelector(".composer")`, "the slow save lands", 3000); await sleep(150);
      assert.ok(Math.abs(await ev(`scrollY`) - y0) < 400, "the page did not jump to the row when the save's answer arrived (only its own shrinking: the composer closes)");
      assert.equal(await ev(`document.activeElement === document.getElementById("theme")`), moveFocus, moveFocus ? "focus the reader moved to the picker stays there" : "no focus was moved: it is not taken to another place");
    }

    // ---- a save whose answer was lost, then a Submit, then another text saved from the same open composer: the new text is a new draft, not the submitted one's id
    for (const opts of [{}, { snapshotLag: 500 }]) {   // the submitted rows are seen at once, or only after the Submit is over
    await fresh(opts); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await ev(`__db.failAfter(1)`);
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "First text.");
    await click(".composer .save"); await until(`document.getElementById("err").textContent.startsWith("Could not save")`, "the lost answer is reported");
    await until(`!document.getElementById("submit").disabled`, "Submit is on"); await click("#submit");
    await until(`__db.log.some(w => w.op === "delete")`, "the first text is submitted (the draft is dropped)", 4000); await sleep(100);
    await type(".composer textarea", "Second text."); await click(".composer .save");
    await until(`document.querySelector(".cmt.draft p")?.textContent === "Second text."`, "the second text shows as a draft", 4000);
    assert.equal(await text("#count"), "1 comment, not submitted");
    assert.deepEqual((await draftsOf()).map(d => d.body), ["Second text."]);
    }

    // ---- the same, but the second text is saved WHILE the Submit runs: it is a new draft and is not deleted by the Submit's cleanup
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await ev(`__db.failAfter(1)`);
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "First text.");
    await click(".composer .save"); await until(`document.getElementById("err").textContent.startsWith("Could not save")`, "the lost answer is reported");
    await until(`!document.getElementById("submit").disabled`, "Submit is on"); await ev(`__db.slow("^review/", 600)`); await click("#submit");
    await sleep(150); await type(".composer textarea", "Second text."); await click(".composer .save");
    await until(`document.querySelector(".cmt.draft p")?.textContent === "Second text."`, "the second text shows as a draft", 3000);
    await until(`__db.log.some(w => w.op === "delete")`, "the Submit is over", 6000); await sleep(300);
    assert.deepEqual((await draftsOf()).map(d => d.body), ["Second text."], "the Submit's cleanup did not delete the new draft");
    assert.equal(await text("#count"), "1 comment, not submitted");
    assert.deepEqual(Object.values(await docs("review/")).filter(d => d.batch).map(d => d.body), ["First text."], "and the batch holds only the first text");

    // ---- the draft whose edit box is open goes in another tab: Save is refused, the box stays with its text and the focus as a new comment, Submit is on again, and the next Save stores it
    for (const how of ["deleted", "submitted"]) {
      await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle"); await draft("a", 2, "Another one."); await draft("a", 0, "First words."); await click(".cmt.draft .edit"); await until(`document.querySelector(".composer textarea")`, "editing"); await type(".composer textarea", "First words, better.");
      await ev(`(([p, d]) => { const id = p.split("/").at(-1); if (${how === "submitted"}) { __db.put("review/bx/comments/" + id + "-" + d.at, { ...d, batch: "bx" }); __db.put("review/bx", { status: "submitted", count: 1, verdicts: 0, author: "u1", at: Date.now(), tips: {} }); } __db.remove(p); })(Object.entries(__db.docs(${q(DRAFTS)})).find(([, d]) => d.body === "First words."))`); await sleep(100);
      await ev(`document.querySelector(".composer textarea").focus()`); await click(".composer .save"); await sleep(200);
      assert.deepEqual(await ev(`[document.querySelector(".composer textarea")?.value, document.activeElement?.matches(".composer textarea"), document.getElementById("submit").disabled, document.querySelector(".composer .where").textContent.slice(0, 11)]`), ["First words, better.", true, false, "New comment"], how + ": the box is a new comment");
      assert.match(await text("#err"), new RegExp(`^This draft was ${how}\\. Your text is still here`));
      assert.deepEqual(await ev(`[...document.querySelectorAll(".cmt.draft p")].map(p => p.textContent)`), ["Another one."], how + ": the card of the draft that is gone goes too, though it was saved a moment ago");
      await click(".composer .save"); await until(`!document.querySelector(".composer")`, "saved"); assert.deepEqual([Object.values(await ev(`__db.docs(${q(DRAFTS)})`)).map(d => d.body).sort(), await text("#err")], [["Another one.", "First words, better."], ""], how);
    }

    // ---- keyboard focus stays near the row when the composer closes (Save, Cancel, and the edit of a draft)
    const rid1 = await rowId("a", 0);
    await click(`#${rid1} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "Focus me.");
    await click(".composer .cancel");
    assert.equal(await ev(`document.activeElement === document.querySelector("#${rid1} button.add")`), true, "after Cancel the row's + has focus");
    await click(`#${rid1} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "Focus again.");
    await click(".composer .save"); await until(`!document.querySelector(".composer")`, "saved");
    assert.equal(await ev(`document.activeElement === document.querySelector("#${rid1} button.add")`), true, "after Save draft the row's + has focus");
    await click(".cmt.draft .edit"); await until(`document.querySelector(".composer textarea")`, "edit composer"); await click(".composer .cancel");
    assert.equal(await ev(`document.activeElement?.matches(".cmt.draft .edit")`), true, "after cancelling an edit the card's Edit has focus");

    // ---- Save draft twice quickly makes one draft
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await ev(`__db.slow("^data/users", 150)`);
    await click(`#${await rowId("a", 0)} button.add`); await until(`document.querySelector(".composer textarea")`, "composer"); await type(".composer textarea", "once");
    await ev(`(f => { f.requestSubmit(); f.requestSubmit(); })(document.querySelector(".composer"))`);
    await until(`!document.querySelector(".composer")`, "saved"); await sleep(300);
    assert.equal((await draftsOf()).length, 1, "a double click on Save draft is one draft");

    // ---- a composer restored after a republish records where its line is now, and a key that agrees
    await fresh();
    const where = await ev(`(r => ({ id: r.id, path: r.dataset.path, line: +r.dataset.line, text: r.querySelector("pre").textContent, tip: document.querySelector("#A1-all").dataset.tip }))(${ROW("a", 0)})`);
    await fresh({ hot: true, hotData: { sel: "A1", compose: { node: "A1", commit: null, tip: "OLDTIP", path: where.path, side: "new", line: where.line + 500, text: where.text, body: "restored", edit: null } } });
    await until(`document.querySelector(".composer textarea")`, "the restored composer");
    await click(".composer .save"); await until(`document.querySelector(".cmt.draft")`, "saved");
    const rec = (await draftsOf())[0];
    assert.deepEqual([rec.tip, rec.line, rec.key], [where.tip, where.line, JSON.stringify([where.tip, where.path, "side" in rec ? rec.side : "new", where.line, where.text])], "tip, line and key all describe the line it was placed on");

    // ---- a comment is never out of sight: a closed commit and a folded generated file open for it
    await fresh(); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    const sha2 = await ev(`JSON.parse(document.getElementById("data").textContent).nodes.find(n => n.id === "A1").commits[0].sha`);
    const cr = await ev(`(r => ({ path: r.dataset.path, line: +r.dataset.line, text: r.querySelector("pre").textContent, id: r.id }))(document.querySelector('.diffset[data-commit="${sha2}"] .row[data-side="new"]'))`);
    await ev(`__db.put("review/vx/comments/c1", { node: "A1", commit: ${q(sha2)}, tip: ${q(sha2)}, path: ${q(cr.path)}, side: "new", line: ${cr.line}, text: ${q(cr.text)}, key: "k", body: "in a closed commit", batch: "vx", author: "u2", at: 1 })`);
    await ev(`__db.put("review/vx", { status: "submitted", count: 1, author: "u2", at: 1, tips: {} })`);
    await until(`document.querySelector(".cmt")`, "the comment");
    await until(`document.getElementById(${q(cr.id)}).checkVisibility()`, "the commit holding it opens");
    // the reader closes it again: saving a draft elsewhere does not open it once more
    await ev(`document.getElementById(${q(cr.id)}).closest("details").querySelector("summary").click()`);
    await until(`!document.getElementById(${q(cr.id)}).closest("details").open`, "the reader closes the commit"); await sleep(100);
    await draft("a", 1, "Elsewhere."); await sleep(200);
    assert.equal(await ev(`document.getElementById(${q(cr.id)}).closest("details").open`), false, "a commit the reader closed stays closed when something else is saved");
    await click("#book-B1"); await until(`document.querySelector("section.node").id === "node-B1"`, "B1");
    const gen = await ev(`(r => ({ path: r.dataset.path, line: +r.dataset.line, text: r.querySelector("pre").textContent, id: r.id, btn: r.closest(".code").id }))(document.querySelector("#B1-all .code[hidden] .row[data-side='new']"))`);
    assert.equal(await ev(`document.getElementById(${q(gen.id)}).checkVisibility()`), false, "the generated file's rows start folded");
    await ev(`__db.put("review/vx/comments/c2", { node: "B1", commit: null, tip: "t", path: ${q(gen.path)}, side: "new", line: ${gen.line}, text: ${q(gen.text)}, key: "k", body: "in a folded generated file", batch: "vx", author: "u2", at: 2 })`);
    await until(`document.getElementById(${q(gen.id)}).checkVisibility()`, "the generated file opens for it");
    assert.match(await ev(`document.querySelector('[aria-controls="${gen.btn}"]').textContent`), /^Hide/, "and its button says so");

    // ---- 45 submitted batches already there: every one of them is shown (the oldest too), and a new submit adds to them
    const many = {}; for (let i = 1; i <= 45; i++) { many["review/old" + i] = { status: "submitted", count: 1, at: i }; many[`review/old${i}/comments/r`] = { node: "A1", commit: null, tip: "t", path: "gone.py", side: "new", line: i, text: "line " + i, key: "k", body: "old batch " + i, batch: "old" + i, author: "u2", at: i }; }
    many["review/old1/comments/bad"] = { node: 5 };   // one row of the wrong shape among them
    await fresh({ seed: many, cacheFirst: true }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await until(`document.querySelectorAll("#outdated .cmt.sent").length === 45`, "all 45 batches' comments (the older ones' first answers came empty from the cache)", 10000);
    assert.equal(await ev(`document.getElementById("older").hidden`), true);
    assert.equal(await ev(`[...document.querySelectorAll("#outdated .cmt p")].some(p => p.textContent === "old batch 1")`), true, "the oldest batch is there");
    assert.equal(await text("#err"), "", "and no error");
    assert.match(await text("#note"), /^1 row /);
    await draft("a", 0, "The 46th batch."); assert.match(await text("#note"), /^1 row /, "a save does not clear the note"); await click("#submit");
    await until(`document.querySelectorAll(".cmt.sent").length === 46`, "the new batch is added to the 45", 6000);
    assert.equal(await ev(`document.querySelector(".cmts .cmt.sent p")?.textContent`), "The 46th batch.");

    // ---- an older batch whose read never answers: the page says so after 10 s, shows the rest, and Retry asks again
    await fresh({ seed: many, hangRead: "^review/old3/comments$" }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await until(`document.querySelectorAll("#outdated .cmt.sent").length >= 42`, "the batches read before the one that hangs", 6000);
    assert.equal(await ev(`document.getElementById("older").hidden`), true, "no complaint before the 10 s are over");
    await until(`!document.getElementById("older").hidden`, "the note about the older batch", 14000);
    assert.match(await text("#oldertext"), /^Some submitted comments or verdicts could not be loaded \(1 read got no answer\)\.$/);
    await until(`document.querySelectorAll("#outdated .cmt.sent").length === 44`, "and the others after it", 3000);
    await draft("a", 0, "A save later."); assert.deepEqual(await ev(`["older", "retry"].map(i => document.getElementById(i).checkVisibility())`), [true, true], "a save does not clear it, and Retry can be pressed");
    await ev(`__db.hangRead(null)`); await click("#retry");
    await until(`document.querySelectorAll("#outdated .cmt.sent").length === 45`, "the batch after Retry", 4000);
    assert.deepEqual(await ev(`["older", "retry"].map(i => document.getElementById(i).checkVisibility())`), [false, false], "both go when it is read");

    // ---- the drafts list has not answered yet: the header does not say "No drafts" (a draft may be there), and when it never answers, it says so
    await fresh({ readDelay: { pattern: "drafts$", ms: 700 } }); await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    assert.equal(await text("#count"), "Loading drafts..."); assert.equal(await ev(`document.getElementById("submit").disabled`), true);
    await until(`document.getElementById("count").textContent.startsWith("No drafts")`, "the answer", 3000);
    await fresh({ seed: { [DRAFTS + "z"]: { node: "A1", commit: null, tip: "t", path: "p", side: "new", line: 1, text: "x", key: "k", body: "Exists.", author: "u1", at: 1 } }, hangRead: "drafts$" });
    await until(`document.documentElement.dataset.db === "ok"`, "the db handle"); await sleep(1000);
    assert.equal(await text("#count"), "Loading drafts...", "no 'No drafts' while there is no answer");
    await until(`document.getElementById("count").textContent.startsWith("The database has not answered")`, "the 10 s note", 12000);
    assert.equal(await ev(`document.getElementById("submit").disabled`), true);

    // ---- a composer's text box dragged taller, in the shorter of two boxes side by side, moves rows without changing the page's height: the
    // ribbons still follow. A tall draft on alpha.py makes it the taller box; the composer is inside the moved block of zeta.py.
    await fresh();
    await until(`document.documentElement.dataset.db === "ok"`, "the db handle");
    await click(`#A1-all-f1-r4 button.add`); await until(`document.querySelector(".composer textarea")`, "composer");
    await type(".composer textarea", "a long draft\n".repeat(30)); await click(".composer .save"); await until(`!document.querySelector(".composer")`, "the draft saved");
    await click(`#A1-all-f4-r1 button.add`); await until(`document.querySelector(".composer textarea")`, "composer");
    // how far (px) each ribbon's arrow ends are from the middle of their rows
    const frames = () => ev(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))`);   // the page redraws them from a ResizeObserver, which runs with the frames and not on the clock
    const astray = `[...document.querySelectorAll("#A1-all path.ribbon")].flatMap(p => { const o = p.closest("svg").getBoundingClientRect().top, r = p.dataset.rows.split(",").map(i => document.getElementById(i).getBoundingClientRect()), d = p.nextElementSibling.getAttribute("d").match(/-?[\\d.]+/g).map(Number);
      return [d[1] - ((r[0].top + r[1].bottom) / 2 - o), d.at(-1) - ((r[2].top + r[3].bottom) / 2 - o)].filter(e => Math.abs(e) > 1); })`;
    await frames();
    assert.deepEqual(await ev(astray), [], "the ribbons meet their rows with the composer open");
    const height = () => ev(`document.getElementById("review").offsetHeight`), undragged = await height();
    await ev(`(t => { t.style.height = t.offsetHeight + 120 + "px"; })(document.querySelector(".composer textarea"))`);
    await frames();
    assert.equal(await height(), undragged, "the drag leaves the page's height alone, so nothing else redraws the ribbons");
    assert.deepEqual(await ev(astray), [], "the ribbons follow the rows the taller text box pushed down");

    // ---- a user capability that fails does not turn the drafts private path into the shared one
    await fresh({ userError: "throw" }); await until(`document.documentElement.dataset.db === "none"`, "comments off");
    assert.match(await text("#err"), /user capability failed/); assert.deepEqual(await ev(`__db.log`), []);
    assert.equal(await ev(`document.querySelectorAll("#review .row button.add").length > 0 && [...document.querySelectorAll("#review .row button.add")].some(x => x.checkVisibility())`), false, "and no + to write with");
    const noAdd = async () => assert.equal(await ev(`[...document.querySelectorAll("#review .row button.add")].some(x => x.checkVisibility())`), false, "no + button is shown that would do nothing");
    // no user capability, or no usable id: no private place for drafts, so comments are off like without a database, with the reason
    for (const opts of [{ uid: null }, { userId: "null" }, { userId: "empty" }, { userId: "undef" }]) {
      await fresh(opts); await until(`document.documentElement.dataset.db === "none"`, "comments off for " + q(opts));
      assert.equal(await text("#count"), "Comments need to know who you are, and this page cannot tell, so it cannot save comments.", q(opts)); await noAdd();
      assert.equal(await ev(`document.getElementById("submit").disabled`), true); assert.deepEqual(await ev(`__db.log`), [], q(opts));
    }

    // ---- a reader who may not write (user.can says false): what was submitted shows, with a note and nothing to press; null (it cannot say) leaves comments on
    const sentRow = { "review/b1": { status: "submitted", count: 1, author: "u2", at: 1, tips: {} }, "review/b1/comments/x": { node: "A1", commit: null, tip: "t", path: "gone.py", side: "new", line: 1, text: "x", key: "k", body: "Seen by a viewer.", batch: "b1", author: "u2", at: 1 } };
    await fresh({ canWrite: false, seed: sentRow, hot: true, hotData: { sel: "A1", compose: { node: "A1", commit: null, tip: "t", path: "p", side: "new", line: 1, text: "x", body: "typed before", edit: null } } });
    await until(`document.querySelector(".cmt.sent p")?.textContent === "Seen by a viewer."`, "the submitted comment"); await noAdd();
    assert.equal(await text("#count"), "You can view this review, but not save comments on it.");
    assert.deepEqual(await ev(`[document.getElementById("submit").disabled, document.querySelector(".composer .save").disabled]`), [true, true]);
    await ev(`document.querySelector(".composer").requestSubmit()`); await sleep(100); assert.deepEqual(await ev(`__db.log`), [], "nothing is written");
    await fresh({ canWrite: null }); await until(`document.documentElement.dataset.db === "ok"`, "comments on"); await draft("a", 0, "Saved.");

    // ---- no db capability: a visible note, no dead + buttons
    await fresh({ noDb: true });
    await until(`document.documentElement.dataset.db === "none"`, "the no-db state");
    assert.match(await ev(`document.getElementById("count").textContent`), /need the database capability/);
    assert.equal(await ev(`document.getElementById("count").checkVisibility()`), true, "the note is visible");
    await noAdd();
    assert.equal(await ev(`document.getElementById("submit").disabled`), true);
    assert.deepEqual(await ev(`__db.log`), []);
    assert.deepEqual(dialogs, ["beforeunload"], "navigating away from the page with a draft, after a real key press, asked first, once (and the pages with no drafts did not)");
    // a db that never answers (offline): after the page's 10 s patience it says so, and does not leave dead buttons
    await fresh({ hang: true });
    assert.equal(await ev(`document.documentElement.dataset.db`), "wait", "still waiting at first");
    await until(`document.documentElement.dataset.db === "none"`, "the offline note (10 s)", 14000);
    assert.match(await ev(`document.getElementById("count").textContent`), /need the database capability/);
  } finally { await b.close(); }
  console.log("comments ok");
})().catch(e => { console.error("AntiqueSteps comments.js: " + e.message + "\n" + String(e.stack).split("\n").filter(l => /comments\.js:\d+/.test(l)).slice(0, 2).join("\n")); process.exit(1); });
