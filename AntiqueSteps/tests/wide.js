// Comments on a whole node, file or commit, in chromium against the db stub, on the page's clock (clock.js): node wide.js PAGE.html. PAGE is the built example page.
//  - the four places (the node's heading, a file in its diff, a file in a commit's diff, a commit's row): the button's name, the composer and the card right under that heading, the record,
//    edit, delete, Submit in one batch with a line's comment and a verdict; by keyboard, with the focus going back; generated and deleted files, and a commit without file changes;
//  - a closed commit opens once for its comment; a button never toggles the commit, ticks Viewed or touches the verdict;
//  - after new commits: a node's and a file's comment stay and say which tip they were made on; a file, commit or commit's file that is gone is outdated, in words;
//  - a failed and a late write, a republish with typed text, another tab;
//  - drafts on a node that is not in the stack: listed, edited, deleted, a verdict discarded, sent; typed text on one is kept; also when every step is pending.
// The record itself, and the rules of where one goes, are in wide.test.js. Exits 1 and lists every failure.
const { launch } = require("./cdp"), clock = require("./clock"), fx = require("./commentfx"), fs = require("fs"), os = require("os"), path = require("path");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: wide.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, P = "data/users/u1/lists/drafts/";
// the same page with its data changed by f, in a file of its own
const html = fs.readFileSync(page, "utf8"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "wide-"));
const variant = (name, f) => { const file = path.join(dir, name + ".html"); fs.writeFileSync(file, html.replace(/(<script[^>]*id="data"[^>]*>)([\s\S]*?)(<\/script>)/, (_, a, d, z) => { const D = JSON.parse(d); f(D); return a + JSON.stringify(D).replace(/</g, "\\u003c") + z; })); return file; };

(async () => {
  const b = await launch(), sleep = ms => b.pass(ms), ev = b.ev, fails = new Set(), fail = (...p) => fails.add(p.join(" ")); let script; await clock.install(b);
  const same = (where, got, want) => { if (q(got) !== q(want)) fail(`${where}: got ${q(got)}, wanted ${q(want)}`); }, ok = (where, c) => { if (!c) fail(where); };
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  const fresh = async (opts = {}, width = 1366, file = page) => { if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script }); script = await fx.install(b, opts); await b.open(file, width); };
  const ready = async () => { await fx.until(b, `document.documentElement.dataset.db === "ok" && !/Loading/.test(document.getElementById("count").textContent)`, "the drafts"); await sleep(50); };
  const drafts = async () => Object.entries(await ev(`__db.docs(${q(P)})`)).map(([p, d]) => ({ id: p.slice(P.length), ...d }));
  const click = s => ev(`document.querySelector(${q(s)}).click()`), type = t => ev(`(e => { e.value = ${q(t)}; e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector(".composer textarea"))`);
  const select = async n => { await click(`#book-${n}`); await sleep(50); }, text = s => ev(`document.querySelector(${q(s)})?.textContent ?? null`), count = () => text("#count");
  const key = async (k, code, vk, t) => { for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "keyDown" && t ? { text: t } : {}) }); };
  // what follows the heading of a button: "composer", the texts of the cards there, or null; with a composer after the cards, both
  const under = id => ev(`(b => { const h = b.closest("header,.fhead") ?? b.parentElement.querySelector("summary"), out = []; for (let e = h.nextElementSibling; e?.matches(".cmts,.composer"); e = e.nextElementSibling) out.push(e.matches(".composer") ? "composer" : [...e.querySelectorAll(".cmt p")].map(p => p.textContent)); return out; })(document.getElementById(${q(id)}))`);
  const write = async (id, t) => { await ev(`document.getElementById(${q(id)}).click()`); await sleep(20); await type(t); await click(".composer .save"); await fx.until(b, `!document.querySelector(".composer")`, "the draft saved"); await sleep(50); };
  const lost = sel => ev(`[...document.querySelectorAll(${q(sel + " .cmt")})].map(c => [c.querySelector("p").textContent, c.querySelector("blockquote")?.textContent.replace(/\\s+/g, " ").trim() ?? null])`);

  try {
    await fresh(); await ready();
    const N = await ev(`Object.fromEntries(JSON.parse(document.getElementById("data").textContent).nodes.filter(n => !n.pending).map(n => [n.id, { branch: n.branch, tip: n.tip, files: Object.keys(n.files), commits: n.commits.map(c => ({ sha: c.sha, subject: c.subject })) }]))`);
    const c = N.A1.commits[0], cid = `c-A1-${c.sha.slice(0, 12)}`, btns = `[...document.querySelectorAll("#node-A1 button.wide")]`;
    const f = await ev(`document.querySelector("#A1-all .fhead .wide").dataset.path`), whole = await ev(`document.querySelector("#A1-all .fhead .wide").id`), part = await ev(`document.querySelector("#${cid} .fhead .wide").id`), g = await ev(`document.getElementById(${q(part)}).dataset.path`);
    const PLACES = { node: "w-A1", file: whole, inCommit: part, commit: cid + "-w" }, short = c.sha.slice(0, 9);

    // ---- the buttons: one per place, named with what they are of; none is just "Comment", as the verdict is
    same("one for the node, one for each commit, and one for each file box", await ev(`[${btns}.filter(x => x.dataset.scope === "node").length, ${btns}.filter(x => x.dataset.scope === "commit").length === ${N.A1.commits.length}, ${btns}.filter(x => x.dataset.scope === "file").length === document.querySelectorAll("#node-A1 .file").length]`), [1, true, true]);
    same("their names", await ev(`${q(Object.values(PLACES))}.map(i => document.getElementById(i).getAttribute("aria-label"))`), ["Comment on node A1", `Comment on file ${f}`, `Comment on file ${g} in commit ${short}`, `Comment on commit ${short}`]);
    same("their words", await ev(`[...new Set(${btns}.map(x => x.textContent))].sort()`), ["Comment on commit", "Comment on file", "Comment on node"]);
    ok("every name begins with the words that are seen", await ev(`${btns}.every(x => x.getAttribute("aria-label").startsWith(x.textContent + " "))`));

    // ---- each place: the composer under its heading, then the card; the record
    const was = await ev(`[document.querySelectorAll(".viewed input:checked").length, document.getElementById("vstate").textContent, document.getElementById(${q(cid)}).open]`);
    const want = { node: { scope: "node", node: "A1", commit: null, tip: N.A1.tip, key: q([N.A1.tip, "node", null]) }, file: { scope: "file", node: "A1", commit: null, path: f, tip: N.A1.tip, key: q([N.A1.tip, "file", f]) },
      inCommit: { scope: "file", node: "A1", commit: c.sha, subject: c.subject, path: g, tip: c.sha, key: q([c.sha, "file", g]) }, commit: { scope: "commit", node: "A1", commit: c.sha, subject: c.subject, tip: c.sha, key: q([c.sha, "commit", null]) } };
    for (const [k, id] of Object.entries(PLACES)) {
      await ev(`document.getElementById(${q(id)}).click()`); await sleep(20);
      same(`${k}: the composer is under the heading`, await under(id), ["composer"]);
      same(`${k}: it can be typed in`, await ev(`[document.activeElement.matches(".composer textarea"), document.querySelector(".composer").checkVisibility()]`), [true, true]);
      await type(`On ${k}.`); await click(".composer .save"); await fx.until(b, `!document.querySelector(".composer")`, "the draft saved"); await sleep(50);
      same(`${k}: the card is under the heading`, await under(id), [[`On ${k}.`]]);
      same(`${k}: the focus is back on the button`, await ev("document.activeElement.id"), id);
      const { id: _, author, at, body, ...d } = (await drafts()).find(d => d.body === `On ${k}.`) ?? {};
      same(`${k}: the record`, Object.entries(d).sort(), Object.entries(want[k]).sort()); ok(`${k}: who and when`, author === "u1" && at > 0);
    }
    same("a commit is opened for its comment", [was[2], await ev(`document.getElementById(${q(cid)}).open`)], [false, true]);
    same("no file is ticked and no verdict set", await ev(`[document.querySelectorAll(".viewed input:checked").length, document.getElementById("vstate").textContent]`), was.slice(0, 2));
    same("they are counted as comments", await count(), "4 comments, not submitted");
    await click(`#${cid} summary`); await sleep(50); await write(PLACES.node, "Another."); same("a commit closed again stays closed when another comment comes", await ev(`document.getElementById(${q(cid)}).open`), false);

    // ---- edit and delete, from the card; the composer stays in its place
    await click("section.node > .cmts .edit"); await sleep(20); same("an edit opens under the heading, after the others", await under(PLACES.node), [["Another."], "composer"]);
    await type("On node, reworded."); await click(".composer .save"); await fx.until(b, `!document.querySelector(".composer")`, "the edit saved"); await sleep(50);
    same("reworded, the record is of the same thing", (await drafts()).filter(d => d.scope === "node").map(d => [d.body, d.tip, d.path ?? null]).sort(), [["Another.", N.A1.tip, null], ["On node, reworded.", N.A1.tip, null]]);
    await ev(`[...document.querySelectorAll("section.node > .cmts .cmt")].find(c => /Another/.test(c.textContent)).querySelector(".del").click()`); await sleep(100); same("deleted", [await under(PLACES.node), await count()], [[["On node, reworded."]], "4 comments, not submitted"]);

    // ---- typed text is not lost: another button, another node, a republish
    await ev(`document.getElementById(${q(whole)}).click()`); await sleep(20); await type("Half a thought"); await click(`#${PLACES.node}`); await sleep(20);
    same("another button does not replace typed text", [await under(whole), await ev(`document.querySelector(".composer textarea").value`)], [["On file."].length ? [["On file."], "composer"] : 0, "Half a thought"]);
    await select("A2"); same("another node: its text is not there", await ev(`!!document.querySelector(".composer")`), false); await click("#w-A2"); await sleep(50);
    same("a button there leads back to it", [await ev(`document.querySelector("section.node").id`), await under(whole), await ev(`document.activeElement.matches(".composer textarea")`)], ["node-A1", [["On file."], "composer"], true]);

    // ---- one batch of every kind, with a line's comment and a verdict
    await click(".composer .cancel"); await sleep(20); same("Cancel gives the focus back", await ev("document.activeElement.id"), whole);
    await fx.comment(b, "a", 0, "On a line."); await click('.vbtns button[data-v="comment"]'); await sleep(200); same("the bar", await count(), "5 comments, 1 verdict, not submitted");
    await click("#submit"); await fx.until(b, `document.querySelectorAll(".cmt.sent").length === 5 && !document.querySelector(".cmt.draft")`, "the batch sent", 6000); await sleep(100);
    const docs = await ev(`__db.docs("review/")`), marker = Object.entries(docs).find(([p]) => /^review\/[^/]+$/.test(p))[1], rows = Object.entries(docs).filter(([p]) => /\/comments\//.test(p)).map(([, d]) => d);
    same("the marker", [marker.count, marker.verdicts, marker.tips], [5, 1, { A1: N.A1.tip }]); same("the rows", rows.map(r => r.scope ?? "line").sort(), ["commit", "file", "file", "line", "node"]);
    same("they show as submitted where they were", [await under(PLACES.node), await under(whole), await under(part), await under(PLACES.commit), await ev(`document.querySelectorAll(".cmt .edit").length`)], [[["On node, reworded."]], [["On file."]], [["On inCommit."]], [["On commit."]], 0]);

    // ---- the keyboard alone: Tab from Mark as read, Enter, type, Tab to Save
    await fresh(); await ready(); await ev(`document.getElementById("readnode").focus()`); await key("Tab", "Tab", 9); same("Tab from Mark as read", await ev("document.activeElement.id"), "w-A1");
    await key("Enter", "Enter", 13, "\r"); await sleep(20); await b.cmd("Input.insertText", { text: "By keyboard." }); await key("Tab", "Tab", 9); await key("Enter", "Enter", 13, "\r"); await sleep(200);
    same("saved, and the focus is back", [(await drafts()).map(d => d.body), await ev("document.activeElement.id")], [["By keyboard."], "w-A1"]);
    // a commit's button does not open or close it on Cancel, and Space on it is not the summary's
    await ev(`document.getElementById(${q(cid + "-w")}).focus()`); await key(" ", "Space", 32, " "); await sleep(20); same("Space on a commit's button", [await under(cid + "-w"), await ev(`document.getElementById(${q(cid)}).open`)], [["composer"], true]); await click(".composer .cancel"); await sleep(20);

    // ---- generated files (folded, and a deleted one that is only its name), and a commit without file changes
    await select("C1"); const gen = await ev(`[...document.querySelectorAll("#C1-all .fhead .wide")].map(x => [x.id, [...x.closest(".fhead").querySelectorAll("em")].map(e => e.textContent).join(" ")]).filter(x => /generated/.test(x[1]))`);
    ok("a deleted generated file is among them: " + q(gen), gen.some(x => /deleted/.test(x[1])));
    await select("B1"); const folded = await ev(`(x => [x.closest(".fhead").querySelector(".wide").id, x.getAttribute("aria-controls")])(document.querySelector("#B1-all .show-gen"))`);
    await write(folded[0], "On a generated file."); same("a folded file's comment shows, and leaves it folded", [await under(folded[0]), await ev(`document.getElementById(${q(folded[1])}).hidden`), await ev(`document.querySelector("#B1-all .cmt").checkVisibility()`)], [[["On a generated file."]], true, true]);
    await select("C1"); await write(gen.find(x => /deleted/.test(x[1]))[0], "On a deleted one."); same("a deleted file's", await under(gen.find(x => /deleted/.test(x[1]))[0]), [["On a deleted one."]]);

    // ---- after new commits: what was made on an older tip, a renamed file, a commit that is gone
    const old = { node: "A1", key: "k", author: "u2", batch: "b1" }, older = "0123456789abcdef0123456789abcdef01234567";
    const seed = { "review/b1": { status: "submitted", count: 7 }, ...Object.fromEntries([{ ...old, scope: "node", commit: null, tip: older, body: "node" }, { ...old, scope: "file", commit: null, path: f, tip: older, body: "file" }, { ...old, scope: "file", commit: null, path: "gone.py", tip: older, body: "gone file" },
      { ...old, scope: "commit", commit: older, tip: older, subject: c.subject, body: "gone commit" }, { ...old, scope: "file", commit: older, tip: older, subject: "Old <b>subject</b>", path: g, body: "gone commit's file" }, { ...old, scope: "file", commit: c.sha, tip: c.sha, subject: c.subject, path: "gone.py", body: "never in that commit" },
      { ...old, scope: "commit", commit: c.sha, tip: c.sha, subject: c.subject, body: "commit" }].map((r, i) => [`review/b1/comments/c${i}-${i + 1}`, { ...r, at: i + 1 }])) };
    await fresh({ seed }); await ready(); await fx.until(b, `document.querySelectorAll(".cmt").length === 7`, "the seven"); await sleep(50);
    same("a node's and a file's comment stay, and so does a commit's that is still there", [await under("w-A1"), await under(whole), await under(cid + "-w")], [[["node"]], [["file"]], [["commit"]]]);
    const said = `made on ${older.slice(0, 9)}, before the newest commits`; same("the node's and the file's say which tip they were made on", await ev(`[...document.querySelectorAll(".cmts .cmt .who")].map(w => w.textContent.match(/made on .*/)?.[0] ?? null)`), [said, null, said]);
    same("the others are outdated, in words; the same subject or path elsewhere is no match", await lost("#outdated"), [["gone file", "On the whole file gone.py"], ["gone commit", `On the whole commit 012345678: ${c.subject}`], ["gone commit's file", `On the whole file ${g} in commit 012345678: Old <b>subject</b>`], ["never in that commit", `On the whole file gone.py in commit ${short}: ${c.subject}`]]);
    // the example has no renamed file: the same page, with git's header lines of a rename (and of a copy) in its diff
    for (const [how, now] of [["rename", ` (now ${f})`], ["copy", ""]]) {
      await fresh({ seed: { [P + "r"]: { ...want.file, path: "OLD.md", body: how, author: "u1", at: 1 } } }, 1366, variant(how, D => { const n = D.nodes.find(n => n.id === "A1"), head = `diff --git a/${f} b/${f}\n`; if (!n.diff.includes(head)) throw new Error("no header of " + f); n.diff = n.diff.replace(head, `diff --git a/OLD.md b/${f}\nsimilarity index 90%\n${how} from OLD.md\n${how} to ${f}\n`); })); await ready();
      same(`a file's comment after a ${how} is outdated, and says the new name only of a rename`, [await lost("#outdated"), await under(whole)], [[[how, `On the whole file OLD.md${now}`]], []]);
    }

    // ---- a file that changed type (a link that became a file) is two boxes with one name: only the last, the file as it is now, has the button; the same inside the commit
    const two = "diff --git a/link b/link\ndeleted file mode 120000\nindex 1111111..0000000\n--- a/link\n+++ /dev/null\n@@ -1 +0,0 @@\n-plain.txt\n\\ No newline at end of file\ndiff --git a/link b/link\nnew file mode 100644\nindex 0000000..2222222\n--- /dev/null\n+++ b/link\n@@ -0,0 +1 @@\n+now a file\n";
    await fresh({}, 1366, variant("typechange", D => { const n = D.nodes.find(n => n.id === "A1"); for (const x of [n, n.commits[0]]) { x.diff += two; x.files.link = "now a file\n"; } })); await ready();
    for (const where of ["#A1-all", "#" + cid]) {
      const boxes = await ev(`[...document.querySelectorAll(${q(where + " .file")})].filter(x => x.querySelector("h4").firstChild.textContent === "link").map(x => [x.querySelector("em").textContent, x.querySelector(".wide")?.id ?? null])`);
      same(`${where}: a file that changed type has one button, on its last box`, boxes.map(x => [x[0], !!x[1]]), [["deleted", false], ["new", true]]);
      const btn = boxes.at(-1)?.[1]; if (btn) { await write(btn, "On the link."); same(`${where}: and its comment is under it`, await under(btn), [["On the link."]]); }
    }

    // ---- the draft whose edit box is open goes in another tab: at Save the box becomes a new comment on the same thing, and the next Save stores it; also in the box of nodes that are gone
    for (const [k, at] of [...Object.keys(PLACES).map(k => [k, ".cmts"]), ["a node that is gone", "#gone"]]) {
      const rec = want[k] ?? { scope: "node", node: "ZZ", commit: null, tip: older, key: "k" };
      await fresh({ seed: { [P + "e"]: { ...rec, body: "Before.", author: "u1", at: 1 } } }); await ready(); await click(`${at} .cmt .edit`); await sleep(20); await type("Reworded."); await ev(`__db.remove(${q(P + "e")})`); await sleep(100);
      await click(".composer .save"); await sleep(200); same(`${k}: its draft is gone, the text stays in a new comment`, await ev(`[document.querySelector(".composer textarea")?.value, document.querySelector(".composer .where")?.textContent.slice(0, 11), /^This draft was deleted\\. Your text is still here/.test(document.getElementById("err").textContent)]`), ["Reworded.", "New comment", true]);
      await click(".composer .save"); await sleep(200); same(`${k}: and is saved on the same thing`, (await drafts()).map(d => [d.id === "e", d.body, d.scope, d.node, d.commit ?? null, d.path ?? null]), [[false, "Reworded.", rec.scope, rec.node, rec.commit ?? null, rec.path ?? null]]);
    }

    // ---- a republish with typed text on each kind; then it is saved on the tip of now, or stays with what is gone
    for (const [k, id] of Object.entries(PLACES)) {
      await fresh({ hot: true }); await ready(); if (k === "inCommit") { await click(`#${cid} summary`); await sleep(20); } await ev(`document.getElementById(${q(id)}).click()`); await sleep(20); await type("typed on " + k); const hotData = await ev(`JSON.parse(JSON.stringify(__db.snap()))`);
      if (!hotData.compose.commit) hotData.compose.tip = older;
      await fresh({ hot: true, hotData }); await ready(); same(`${k}: the text is back under its heading`, [await under(id), await ev(`document.querySelector(".composer textarea")?.value`)], [["composer"], "typed on " + k]);
      await click(".composer .save"); await fx.until(b, `!document.querySelector(".composer")`, "saved"); const [d] = await drafts(); same(`${k}: saved on what is there now`, [d.tip, d.key], [want[k].tip, want[k].key]);
    }
    await fresh({ hot: true, hotData: { sel: "A1", compose: { scope: "commit", node: "A1", commit: older, tip: older, subject: "Gone", body: "typed on a commit that is gone", edit: null } } }); await ready();
    same("its commit is gone: the text is in the outdated box", await ev(`[document.querySelector("#outdated .composer textarea")?.value, document.querySelector(".composer .where").textContent]`), ["typed on a commit that is gone", "New comment on the whole commit 012345678: Gone"]);
    for (const bad of [{ scope: "commit", commit: null }, { scope: "file" }, { scope: "nothing" }]) { await fresh({ hot: true, hotData: { sel: "A1", compose: { node: "A1", tip: older, body: "x", ...bad } } }); await ready(); same("junk in the snapshot is no composer: " + q(bad), await ev(`!!document.querySelector(".composer")`), false); }

    // ---- writes that fail, or land late (the rules are late.test.js's): the same as for a line's comment
    await fresh(); await ready(); await ev(`__db.failWrite(1)`); await click("#w-A1"); await sleep(20); await type("Refused once."); await click(".composer .save"); await sleep(200);
    same("refused: the text stays, with an error", [await ev(`document.querySelector(".composer textarea")?.value`), /refused/.test(await text("#err")), (await drafts()).length], ["Refused once.", true, 0]);
    await click(".composer .save"); await sleep(200); same("and is saved by a second press, once", [(await drafts()).map(d => d.body), await text("#err")], [["Refused once."], ""]);
    await ev(`__db.failAfter(1, "timeout", "drafts/", 900)`); await click(".cmt .edit"); await sleep(20); await type("First wording."); await click(".composer .save"); await sleep(100); await type("Last wording."); await click(".composer .save"); await sleep(3000);
    same("an older wording that lands late is written over", [(await drafts()).map(d => d.body), await under("w-A1")], [["Last wording."], [["Last wording."]]]);
    // another tab
    await ev(`__db.put(${q(P + "other")}, ${q({ ...want.file, body: "From another tab.", author: "u1", at: 9 })})`); await sleep(100); same("another tab's draft shows", await under(whole), [["From another tab."]]);
    await ev(`__db.remove(${q(P + "other")})`); await sleep(100); same("and goes", await under(whole), []);

    // ---- a draft with an older wording than the one I submitted says so, with Delete first; also on a node that is gone, where a verdict does too
    const sentAs = (id, d) => ({ [`review/b9/comments/${id}-50`]: { ...d, body: "Later wording.", author: "u1", at: 50, batch: "b9" } }), oldV = { node: "ZZ", tips: { ZZ: older }, author: "u1" };
    await fresh({ seed: { "review/b9": { status: "submitted", count: 2, verdicts: 1, at: 60 }, ...sentAs("o1", want.node), ...sentAs("o2", { ...want.node, node: "ZZ" }), "review/b9/verdicts/ZZ": { ...oldV, verdict: "changes", blocking: false, at: 50, batch: "b9", sent: 60 },
      [P + "o1"]: { ...want.node, body: "Old.", author: "u1", at: 30 }, [P + "o2"]: { ...want.node, node: "ZZ", body: "Old, gone.", author: "u1", at: 30 }, [P + "v-ZZ"]: { ...oldV, kind: "verdict", verdict: "approve", blocking: false, at: 30 }, [P + "o3"]: { ...want.node, body: "Not old.", author: "u1", at: 31 } } }); await ready();
    same("an older wording says so, with Delete first", await ev(`[...document.querySelectorAll(".cmt.draft")].map(c => [c.querySelector("p").textContent, c.querySelector(".newer")?.textContent.match(/a later wording|approve|changes/)?.[0] ?? null, c.querySelector(".acts button").textContent]).sort()`),
      [["Not old.", null, "Edit"], ["Old, gone.", "a later wording", "Delete"], ["Old.", "a later wording", "Delete"], ["Verdict on ZZ: approve", "changes", "Discard draft"]]);
    same("and the bar names the nodes", await count(), "3 comments, 1 verdict, not submitted (dated before what you submitted: A1, ZZ)");

    // ---- no db, or a reader who may only view: no button
    for (const o of [{ noDb: true }, { canWrite: false }]) { await fresh(o); await sleep(200); same("no button without a place to save " + q(o), await ev(`${btns}.some(x => x.checkVisibility())`), false); }

    // ---- drafts on a node that is not in the stack: seen whichever node is shown, sent, edited, deleted
    const Z = { [P + "z1"]: { node: "ZZ", commit: null, tip: older, path: "gone.py", side: "new", line: 3, text: "x = <1>", key: "k", body: "line there", author: "u1", at: 1 }, [P + "z2"]: { scope: "file", node: "ZZ", commit: null, tip: older, path: "a.py", key: "k", body: "file there", author: "u1", at: 2 },
      [P + "v-ZZ"]: { kind: "verdict", node: "ZZ", verdict: "changes", blocking: true, tips: { ZZ: older }, author: "u1", at: 3 }, [P + "here"]: { ...want.node, body: "here", author: "u1", at: 4 } };
    await fresh({ seed: Z }); await ready();
    const box = () => ev(`(g => g.hidden ? null : [...g.querySelectorAll(".cmt")].map(c => c.querySelector("p").textContent))(document.getElementById("gone"))`);
    const sentBox = () => ev(`(d => d && [d.querySelector("summary").textContent, d.open, d.querySelectorAll(".cmt.sent").length, d.querySelectorAll(".cmt button").length])(document.querySelector("#gone details"))`);
    for (const n of ["A1", "B1"]) { await select(n); same(`the box, with ${n} shown`, [await box(), await count()], [["line there", "file there", "Verdict on ZZ: changes, blocking"], "3 comments, 1 verdict, not submitted"]); }
    ok("it says that they are sent", /Submit review sends these drafts too/.test(await text("#gone"))); same("each says what it was on", (await lost("#gone")).map(x => x[1]), ["gone.py:3 (new) x = <1>", "On the whole file a.py", null]);
    ok("and on which node", await ev(`[...document.querySelectorAll("#gone .cmt")].every(c => c.textContent.includes("ZZ"))`));
    await click("#gone .edit"); await sleep(20); same("Edit opens in the box, with the focus", await ev(`[!!document.querySelector("#gone > .composer"), document.activeElement.matches(".composer textarea")]`), [true, true]);
    await type("line there, reworded"); await select("A1"); same("and stays when another node is shown", await ev(`document.querySelector("#gone > .composer textarea")?.value`), "line there, reworded");
    await ev(`document.querySelector("#gone textarea").focus()`); await ev(`__db.put(${q(P + "z3")}, ${q({ ...Z[P + "z2"], body: "third", at: 8 })})`); await sleep(100); same("another tab's draft does not take the focus from it", await ev(`document.activeElement.matches("#gone textarea")`), true);
    await click("#gone .save"); await fx.until(b, `!document.querySelector(".composer")`, "the edit saved"); await sleep(100); const z1 = (await drafts()).find(d => d.id === "z1"); same("saved: the words change, what it was on does not", [z1.body, z1.node, z1.line, z1.tip], ["line there, reworded", "ZZ", 3, older]);
    await ev(`[...document.querySelectorAll("#gone .cmt")].find(c => /third/.test(c.textContent)).querySelector(".del").click()`); await sleep(100); await click("#gone .vdrop"); await sleep(100);
    same("deleted and discarded", [await box(), (await drafts()).map(d => d.id).sort(), await count()], [["file there", "line there, reworded"], ["here", "z1", "z2"], "3 comments, not submitted"]);
    await click("#submit"); await fx.until(b, `document.getElementById("count").textContent.startsWith("No drafts")`, "sent", 6000); same("sent: they stay in the box, as submitted", [await box(), await sentBox(), Object.keys(await ev(`__db.docs("review/")`)).filter(p => /comments/.test(p)).length], [["file there", "line there, reworded"], ["2 submitted comments", false, 2, 0], 3]);
    // submitted comments on it: read-only, apart from the drafts, folded away so that old ones do not push the node down
    const sentZ = { "review/b8": { status: "submitted", count: 1, at: 9 }, "review/b8/comments/s1-9": { ...Z[P + "z2"], body: "sent there", author: "u2", at: 9, batch: "b8" } };
    for (const [what, opts] of [["with no draft", {}], ["for a reader who may only view", { canWrite: false }]]) { await fresh({ seed: sentZ, ...opts }); await fx.until(b, `!document.getElementById("gone").hidden`, "the box " + what);
      same(`a submitted comment, ${what}: folded, under a heading that says nothing of drafts`, [await sentBox(), await text("#gone h3"), await ev(`document.querySelector("#gone .empty")`)], [["1 submitted comment", false, 1, 0], "On branches that are not in the stack any more", null]); }
    await fresh({ seed: { ...sentZ, ...Z } }); await ready(); await fx.until(b, `document.querySelector("#gone .sent")`, "the submitted one");
    same("with drafts: those first, then the submitted one, which says who, on what and on which node", [await box(), await ev(`document.querySelector("#gone .sent").textContent.replace(/\\s+/g, " ")`)], [["line there", "file there", "Verdict on ZZ: changes, blocking", "sent there"], "Submittedu2On ZZOn the whole file a.pysent there"]);
    const sv = (id, node, verdict, at, author, blocking = false, sent = at) => ({ [`review/${id}`]: { status: "submitted", count: 0, verdicts: 1, at: sent }, [`review/${id}/verdicts/${node}`]: { node, verdict, blocking, tips: { [node]: older }, author, at, sent, batch: id } });
    const svs = { ...sv("v1", "ZZ", "approve", 20, "u1", false, 30), ...sv("v2", "ZZ", "changes", 10, "<b>u2</b>", true, 100), ...sv("v3", "A1", "approve", 40, "u1") }, line = () => ev(`[document.querySelector("#gone summary")?.textContent, [...document.querySelectorAll("#gone details > p")].map(p => [p.textContent, p.children.length])]`);
    for (const [seed, says] of [[svs, "1 submitted verdict"], [{ ...svs, ...sentZ }, "1 submitted comment, 1 submitted verdict"]]) { await fresh({ seed }); await ready(); await fx.until(b, `document.querySelector("#gone details > p")`, "the verdict's line"); await sleep(50); same("the verdict on a gone node that was submitted last (not the one set last) is one line: " + says, await line(), [says, [["Verdict on ZZ: changes, blocking. Submitted by <b>u2</b>.", 0]]]); }
    await fresh({ seed: { ...sentZ, ...Z } }); await ready(); await fx.until(b, `document.querySelector("#gone .sent")`, "the submitted one");
    await click("#gone summary"); await sleep(20); await ev(`document.querySelector("#gone summary").focus()`); await ev(`__db.remove(${q(P + "z2")})`); await sleep(100);
    same("opened, it stays open when a draft goes, with the focus on it; and with another node", [await sentBox(), await ev(`document.activeElement.matches("#gone summary")`), (await select("B1"), (await sentBox())[1])], [["1 submitted comment", true, 1, 0], true, true]);
    await fresh({ seed: Z }); await ready(); await ev(`__db.slow("drafts/", 400)`); await ev(`__db.failWrite(1)`); await click("#gone .vdrop"); await sleep(100); same("a verdict that is being discarded is not shown", (await box()).length, 2); await sleep(900); same("a discard that is refused: the verdict is back, with an error", [(await box()).length, /discard the verdict draft on ZZ/.test(await text("#err"))], [3, true]);
    // text typed on a node that has gone since is kept, and can be saved
    await fresh({ hot: true, hotData: { sel: "ZZ", compose: { scope: "node", node: "ZZ", commit: null, tip: older, body: "typed there", edit: null } } }); await ready(); same("text typed on it is kept", await ev(`[document.getElementById("gone").hidden, document.querySelector("#gone > .composer textarea")?.value]`), [false, "typed there"]);
    await click(".composer .save"); await sleep(200); same("and is saved as it was", [(await drafts()).map(d => [d.node, d.tip, d.body]), await box()], [[["ZZ", older, "typed there"]], ["typed there"]]);
    // every step pending: no node is shown, the box is
    await fresh({ seed: Z }, 1366, variant("pending", D => { D.nodes.forEach(n => { n.pending = true; }); })); await ready(); same("every step pending: the box has them all", [await ev(`!!document.querySelector("section.node")`), await box()], [false, ["here", "line there", "file there", "Verdict on ZZ: changes, blocking"]]);
    await click("#gone .edit"); await sleep(20); await type("still editable"); await click("#gone .save"); await sleep(200); same("and they can be edited", (await box())[0], "still editable");

    // ---- a node that shows commits its parent has too says so once, in its header, as text; the others say nothing
    await fresh({}, 390, variant("also", D => { const n = D.nodes.find(n => n.id === "A1"); n.also = [["main", 1], ["foo<i>" + "o".repeat(80), 2]]; })); await ready();
    same("the header says which commits are in the parents too", await ev(`[...document.querySelectorAll("section.node > header #also")].map(p => [p.textContent.replace(/of these \\d+/g, "of these N"), p.children.length, p.scrollWidth <= p.clientWidth && p.getBoundingClientRect().right <= innerWidth])`), [["1 of these N commits seems to be in main too; 2 of these N commits seem to be in foo<i>" + "o".repeat(80) + " too, with another id. So some of the changes below may not be this branch's own. A rebase of " + N.A1.branch + " leaves those commits out: check the result.", 0, true]]);
    await select("B1"); same("another node says nothing", await ev(`!!document.querySelector("#also")`), false);

    // ---- widths: nothing sticks out, a file's name keeps its room, the cards are in their boxes
    for (const w of [320, 360, 768, 1366]) for (const n of ["A1", "B1", "C1"]) {
      await fresh({ seed: { ...seed, ...Z } }, w); await ready(); await select(n); for (let i = 0; i < N[n].commits.length; i++) { await ev(`(d => d.open || d.querySelector("summary").click())(document.querySelectorAll("section.node details")[${i}])`); await sleep(50); }
      same(`${n} at ${w}px: every commit is open`, await ev(`document.querySelectorAll("section.node details:not([open])").length`), 0);
      const bad = await ev(`(() => { const R = e => e.getBoundingClientRect(), out = []; if (document.documentElement.scrollWidth > innerWidth + 2) out.push("the page scrolls sideways");
        for (const b of document.querySelectorAll("button.wide")) { const r = R(b), box = R(b.closest(".fhead,li,header")); if (r.left < box.left || r.right > box.right + 1) out.push(b.id + " sticks out"); if (r.height < 20 || r.width < 20) out.push(b.id + " is " + r.width + "x" + r.height);
          const h = b.closest(".fhead")?.querySelector("h4"), t = document.createRange(); t.selectNodeContents(h ?? b.closest("li")?.querySelector("summary") ?? b.closest("header").querySelector("h2")); for (const l of t.getClientRects()) if (l.width && l.left < r.right - 1 && l.right > r.left + 1 && l.top < r.bottom - 1 && l.bottom > r.top + 1) { out.push(b.id + " lies over the words of its heading"); break; }
          const room = h ? R(h.closest(".file")).width > 482 : innerWidth > 600 || b.id.startsWith("w-"); if (b.querySelector("span").checkVisibility() !== room) out.push(b.id + (room ? " hides its words" : " takes the heading's room with its words")); }
        for (const c of document.querySelectorAll(".cmt")) { const r = R(c), box = R(c.closest(".file,.paper")); if (r.width < 150 || r.left < box.left || r.right > box.right + 1 || c.scrollWidth > c.clientWidth + 1) out.push("a card " + Math.round(r.width) + "px wide does not fit: " + c.textContent.slice(0, 40)); }
        return [...new Set(out)].slice(0, 6); })()`);
      same(`${n} at ${w}px`, bad, []);
    }
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  if (fails.size) { console.error("wide.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("wide.js ok");
})();
