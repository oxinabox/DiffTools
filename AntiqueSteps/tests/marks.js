// Read marks in chromium against the db stub: node marks.js PAGE.html. PAGE is the built example page. Checked, each in a fresh page:
//  - markup: every file of the node's whole diff has a real checkbox in its header, named by its path (generated files and the commits' diffs have none); the node has a 'Mark as read' button
//    with aria-pressed; both work from the keyboard alone; every book says 'n of m files viewed', and so does the node's heading;
//  - what is written: one doc per mark under data/users/<id>/lists/marks, at once, with both blobs of the file's diff, or the tips; off deletes it; nothing under review/, no draft, no Submit held;
//  - the node's mark and the ticks are independent; marking moves no comment, verdict, selection or scroll;
//  - stale: a file whose old or new blob differs, a node whose or whose ancestor's tip differs, is remembered: 'changed since', shown as mixed, not counted; one click makes it fresh, the next takes it off;
//  - another tab at any moment; a quick second click; a failed write, a lost answer clicked again; another device's clock; a republish and leaving the page while a write is out;
//  - reads that never answer, or are never confirmed, no db, no user, a failing user: the controls are off with a note, and nothing says 'not viewed'.
// Exits 1 and lists every failure.
const { launch } = require("./cdp"), clock = require("./clock"), fx = require("./commentfx");
const { sidesOf, fileMark, nodeMark } = require("./load.js").load(["sidesOf", "fileMark", "nodeMark"], ...["line", "verdict", "mark"].map(f => `AntiqueSteps/js/${f}.js`));
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: marks.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, M = "data/users/u1/lists/marks/";

// what the page shows: per file of the shown node its box, [on, mixed, label]; the node's button and its text; the heading's progress and note; every book's label
const view = `(() => { const box = i => [i.indeterminate ? "mixed" : i.checked, i.closest("label").textContent.trim()]; const b = document.getElementById("readnode");
  return { files: Object.fromEntries([...document.querySelectorAll(".viewed input")].map(i => [i.dataset.path, box(i)])), node: [b.getAttribute("aria-pressed"), document.getElementById("readstate").textContent],
    head: document.getElementById("readprog").textContent, note: document.getElementById("readnote").textContent, off: [b, ...document.querySelectorAll(".viewed input")].every(x => x.disabled),
    books: Object.fromEntries([...document.querySelectorAll("#diagram .prog")].map(p => [p.id.slice(5), p.textContent])) }; })()`;
const key = async (b, k, code, vk) => { for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "keyDown" && k === "Enter" ? { text: "\r" } : {}), ...(type === "keyDown" && k === " " ? { text: " " } : {}) }); };

(async () => {
  const b = await launch(), sleep = ms => b.pass(ms), fails = new Set(), fail = (...p) => fails.add(p.join(" ")); let script; await clock.install(b);   // every wait below is on the page's clock (clock.js)
  const same = (where, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(where + `: got ${q(got)}, wanted ${q(want)}`); }, ok = (where, c) => { if (!c) fail(where); };
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  const fresh = async (opts = {}, width = 1366) => { if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script }); script = await fx.install(b, opts); await b.open(page, width); };
  const upto = async (expr, what, ms = 3000) => { for (let i = 0; i < ms / 50; i++) { if (await b.ev(`!!(${expr})`)) return true; await sleep(50); } fail("timed out waiting for " + what); return false; };
  const ready = () => upto(`document.getElementById("readnode") && !document.getElementById("readnode").disabled`, "the marks, enabled");
  const see = () => b.ev(view), docs = async () => Object.fromEntries(Object.entries(await b.ev(`__db.docs("")`)).map(([p, d]) => [p.replace(M, ""), d]));
  const tick = p => b.ev(`[...document.querySelectorAll(".viewed input")].find(i => i.dataset.path === ${q(p)}).click()`), mark = () => b.ev(`document.getElementById("readnode").click()`);
  const select = async id => { await b.ev(`document.getElementById("book-${id}").click()`); await upto(`document.getElementById("node-${id}")`, id); };
  const asks = `(() => { const e = new Event("beforeunload", { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; })()`, warns = () => b.ev(asks);
  try {
    // ---- markup, names, what every book says
    await fresh(); await ready();
    const D = await b.ev(`JSON.parse(document.getElementById("data").textContent)`), N = Object.fromEntries(D.nodes.filter(n => !n.pending).map(n => [n.id, n])), sides = Object.fromEntries(Object.values(N).map(n => [n.id, sidesOf(n.diff, n.generated)]));
    const A = Object.keys(sides.A1), f = "README.md", side = sides.A1[f], total = id => Object.keys(sides[id]).length, says = (n, id = "A1") => `${n} of ${total(id)} files viewed`, tips = { A1: N.A1.tip };
    const row = (path, extra = {}, node = "A1") => ({ [M + fileMark(node, path)]: { node, path, ...sides[node][path], at: 5, ...extra } }), nodeRow = (node, t, at = 5) => ({ [M + nodeMark(node)]: { node, tips: t, at } });
    const v0 = await see();
    same("one box per file of the whole diff, all unticked and called Viewed", v0.files, Object.fromEntries(A.map(p => [p, [false, "Viewed"]]).sort((x, y) => Object.keys(v0.files).indexOf(x[0]) - Object.keys(v0.files).indexOf(y[0]))));
    same("the node is not marked, the heading counts", [v0.node, v0.head, v0.note], [["false", ""], says(0), ""]);
    same("every book with a branch says how much is viewed, a pending step says nothing", v0.books, Object.fromEntries(Object.keys(N).map(id => [id, says(0, id)])));
    same("no box in a commit's diff", await b.ev(`document.querySelectorAll(".commits .viewed").length`), 0);
    const ax = (await b.cmd("Accessibility.getFullAXTree")).nodes.filter(n => !n.ignored), role = r => ax.filter(n => n.role?.value === r).map(n => n.name?.value);
    for (const p of A) ok(`a checkbox named by ${p}: ${role("checkbox").join(" | ")}`, role("checkbox").includes("Viewed: " + p));
    ok("a button named Mark as read", role("button").includes("Mark as read"));
    ok("a file's heading is its name and tags, without the box: " + role("heading").join(" | "), role("heading").some(h => /^README\.md ?edit$/.test(h)) && !role("heading").some(h => /Viewed/.test(h)));
    ok("a book's description says its progress", ax.some(n => n.role?.value === "button" && /Feed fixtures/.test(n.name?.value) && n.description?.value.includes(says(0))));
    await select("B1"); same("generated files have no box, and are not counted", [N.B1.generated.length > 0, await b.ev(`[...document.querySelectorAll("#B1-all .file")].filter(x => x.querySelector(".show-gen") && x.querySelector(".viewed")).length`), Object.keys((await see()).files).length, (await see()).head], [true, 0, total("B1"), says(0, "B1").replace("1 files", "1 file")]);
    await select("A1");

    // ---- a tick and a mark: at once, private, one doc each
    await tick(f); await upto(`document.querySelectorAll(".viewed input:checked").length === 1 && Object.keys(__db.docs(${q(M)})).length === 1`, "the tick");
    const d1 = await docs(), rec = d1[fileMark("A1", f)];
    same("one doc, private, holding the file and both blobs of its diff", [Object.keys(d1), rec && [rec.node, rec.path, rec.old, rec.new, typeof rec.at]], [[fileMark("A1", f)], ["A1", f, side.old, side.new, "number"]]);
    const v1 = await see();
    same("it is counted in the heading and on its book only", [v1.files[f], v1.head, v1.books], [[true, "Viewed"], says(1), { ...v0.books, A1: says(1) }]);
    same("a tick does not mark the node", v1.node, ["false", ""]);
    same("it is no draft: nothing to submit, and leaving does not ask", [await b.ev(`document.getElementById("count").textContent`), await b.ev(`document.getElementById("submit").disabled`), await warns()], ["No drafts, nothing to submit", true, false]);
    for (const p of A.slice(1)) if (!(await see()).files[p][0]) await tick(p); await sleep(200);
    same("all files ticked: the node is still not marked read", [(await see()).head, (await see()).node], [says(A.length), ["false", ""]]);
    await mark(); await upto(`document.getElementById("readnode").getAttribute("aria-pressed") === "true"`, "the node's mark"); await sleep(100);
    const nr = (await docs())[nodeMark("A1")]; same("the node's mark holds the tips", nr && [nr.node, nr.tips], ["A1", tips]);
    for (const p of A) await tick(p); await sleep(200);
    same("ticks taken off are deleted, and the node stays marked", [Object.keys(await docs()), (await see()).head, (await see()).node], [[nodeMark("A1")], says(0), ["true", "Read."]]);
    await mark(); await sleep(150); same("and off again: no doc is left, and nothing ever went to review/ or the drafts", [await docs(), await b.ev(`__db.log.filter(w => !w.path.startsWith(${q(M)})).length`)], [{}, 0]);
    await select("C1"); await mark(); await sleep(150); same("marking a node ticks none of its files", [(await see()).head, Object.keys(await docs())], [says(0, "C1"), [nodeMark("C1")]]);
    same("a merge node's mark holds every ancestor's tip", (await docs())[nodeMark("C1")].tips, { C1: N.C1.tip, A2: N.A2.tip, A1: N.A1.tip, B1: N.B1.tip });

    // ---- the keyboard alone
    await fresh(); await ready();
    await b.ev(`document.getElementById("readnode").focus()`); await key(b, "Enter", "Enter", 13); await sleep(150);
    same("Enter on the button marks the node, the focus stays", [(await see()).node[0], await b.ev(`document.activeElement.id`)], ["true", "readnode"]);
    await b.ev(`document.querySelector(".viewed input").focus()`); await key(b, " ", "Space", 32); await sleep(150);
    same("Space on a box ticks it, the focus stays", [(await see()).head, await b.ev(`document.activeElement.checked`)], [says(1), true]);
    await key(b, " ", "Space", 32); await sleep(150); same("and again: off", (await see()).head, says(0));
    // on this page without drafts, which would make it ask as well
    await b.ev(`__db.slow("marks/", 1500)`); await tick(f); await sleep(50); same("leaving while a mark is being saved asks", [await b.ev(`document.getElementById("count").textContent`), await warns()], ["No drafts, nothing to submit", true]);
    await upto(`!${asks}`, "leaving not to ask, once the mark is saved", 10000); ok("and it is saved", fileMark("A1", f) in await docs());

    // ---- next to comments and verdicts: nothing moves, Submit is not held and sends no mark
    await fresh(); await ready(); await fx.comment(b, "a", 1, "Stays."); await b.ev(`document.querySelector('.vbtns [data-v=changes]').click()`); await sleep(200);
    const around = `(() => ({ at: document.querySelector(".cmt").closest(".cmts").previousElementSibling.id, out: document.getElementById("outdated").hidden, v: document.getElementById("vstate").textContent, seal: document.getElementById("seal-A1").textContent, sel: document.querySelector(".book.sel").id, count: document.getElementById("count").textContent, y: scrollY }))()`;
    await b.ev(`scrollTo(0, 500)`); const was = await b.ev(around); await tick(f); await mark(); await sleep(200);
    same("marking moves no comment, verdict, selection or scroll, and is not counted as a draft", await b.ev(around), was);
    await b.ev(`__db.slow("marks/", 1500)`); await tick(A[1]); await sleep(50);
    same("while a mark is being saved Submit is on", [await b.ev(`document.getElementById("submit").disabled`), await b.ev(`document.getElementById("count").textContent`)], [false, "1 comment, 1 verdict, not submitted"]);
    await b.ev(`document.getElementById("submit").click()`); await upto(`document.querySelector(".cmt.sent")`, "sent"); same("Submit sent the comment and the verdict, no mark", Object.keys(await b.ev(`__db.docs("review/")`)).map(p => p.split("/")[2] ?? "marker").sort(), ["comments", "marker", "verdicts"]);

    // ---- stale: remembered, said in words, not counted; one click makes it fresh, the next takes it off
    const X = "9".repeat(40), [g, h] = A.slice(1);
    await fresh({ seed: { ...row(f), ...row(g, { old: X }), ...row(h, { new: X }), ...row("gone.py", { old: X, new: X }), ...nodeRow("A1", { A1: X }), ...nodeRow("B1", { B1: N.B1.tip, A1: X }), ...nodeRow("A2", { A2: N.A2.tip }), ...nodeRow("C1", { C1: N.C1.tip, A2: N.A2.tip, A1: N.A1.tip, B1: N.B1.tip, Z9: X }) } }); await ready();
    const s = await see();
    same("a file whose old side changed, or whose new side did, is stale: mixed, in words; the unchanged one keeps its tick", [s.files[f], s.files[g], s.files[h], s.head], [[true, "Viewed"], ["mixed", "Changed since viewed"], ["mixed", "Changed since viewed"], says(1)]);
    same("the node's tip changed: mixed, in words", s.node, ["mixed", "Changed since you read it (A1)."]);
    ok("and the button says why", (await b.cmd("Accessibility.getFullAXTree")).nodes.some(n => n.role?.value === "button" && n.name?.value === "Mark as read" && n.description?.value === "Changed since you read it (A1)."));
    same("typing in a composer rewrites no status text", await b.ev(`(async () => { let n = 0; document.querySelector("#A1-all .row button.add").click(); const t = document.querySelector(".composer textarea"), o = new MutationObserver(l => { n += l.length; }); for (const id of ["readstate", "vstate"]) o.observe(document.getElementById(id), { childList: true, characterData: true, subtree: true }); for (const c of ["a", "ab", "abc"]) { t.value = c; t.dispatchEvent(new Event("input", { bubbles: true })); } await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); document.querySelector(".composer .cancel").click(); return n; })()`), 0);
    ok("the stale label is in the box's name", (await b.cmd("Accessibility.getFullAXTree")).nodes.some(n => n.role?.value === "checkbox" && n.name?.value === "Changed since viewed: " + g));
    for (const [id, why] of [["B1", "A1"], ["A2", "A1"], ["C1", "Z9"]]) { await select(id); same(`${id}: an ancestor's tip moved, one is new, or one is gone`, (await see()).node, ["mixed", `Changed since you read it (${why}).`]); }
    await select("A1"); await tick(g); await mark(); await sleep(200);
    same("one click makes each fresh, on what is shown now", [(await see()).files[g], (await see()).node, (await see()).head, (await docs())[fileMark("A1", g)].old, (await docs())[nodeMark("A1")].tips], [[true, "Viewed"], ["true", "Read."], says(2), sides.A1[g].old, tips]);
    await tick(g); await mark(); await sleep(200); same("the next click takes it off", [(await see()).files[g], (await see()).node, fileMark("A1", g) in await docs(), nodeMark("A1") in await docs()], [[false, "Viewed"], ["false", ""], false, false]);

    // ---- another tab, at any moment; another device's clock plays no part
    for (const skew of [-60000, 60000]) {
      await fresh(); await ready(); const put = (p, old = sides.A1[p].old) => b.ev(`__db.put(${q(M + fileMark("A1", p))}, ${q({ node: "A1", path: p, ...sides.A1[p], old })} && { ...${q({ node: "A1", path: p, ...sides.A1[p], old })}, at: Date.now() + ${skew} })`), drop = p => b.ev(`__db.remove(${q(M + fileMark("A1", p))})`);
      await put(f); await sleep(100); same("another tab's tick shows", (await see()).files[f], [true, "Viewed"]);
      await tick(f); await sleep(100); same(`a click here takes off a tick from a clock ${skew / 1000} s away`, [(await see()).files[f], await docs()], [[false, "Viewed"], {}]);
      await tick(f); await sleep(100); await drop(f); await sleep(3200); same("another tab takes off this tab's tick", (await see()).files[f], [false, "Viewed"]);
      await tick(f); await put(g); await sleep(100); same("two tabs tick two files at once: both stay", [(await see()).head, Object.keys(await docs()).length], [says(2), 2]);
      await put(f, X); await sleep(3200); same("another tab's older view of the file is shown as stale", (await see()).files[f][0], "mixed");
      await tick(f); await sleep(100); same("and a click here is fresh, whatever the clocks say", (await see()).files[f], [true, "Viewed"]);
    }

    // ---- quick clicks while a write is out; the snapshot that comes late
    for (const opts of [{}, { snapshotLag: 400 }]) for (const [n, on] of [[1, true], [2, false], [3, true]]) {
      await fresh(opts); await ready(); await b.ev(`__db.slow("marks/", 150)`); for (let i = 0; i < n; i++) { await tick(f); same(`click ${i + 1} shows at once`, (await see()).files[f][0], i % 2 === 0); await sleep(30); }
      await sleep(n * 150 + 600); same(`${n} quick clicks: as the last one asked`, [(await see()).files[f][0], fileMark("A1", f) in await docs()], [on, on]);
    }
    await fresh(); await ready(); await b.ev(`__db.slow(${q(fileMark("A1", f).replace(/\./g, "\\."))}, 1500)`); await tick(f); await tick(g); await sleep(200);
    ok("a slow write of one file does not hold up another's", fileMark("A1", g) in await docs() && !(fileMark("A1", f) in await docs())); await sleep(1500);
    await fresh({ snapshotLag: 500 }); await ready(); await tick(f); let gap = false; for (let i = 0; i < 40; i++) { gap ||= (await see()).files[f][0] !== true; await sleep(25); } ok("from the click on, the tick never goes away while its snapshot is late", !gap);

    // ---- a write that fails; one whose answer is lost
    const err = () => b.ev(`document.getElementById("err").textContent`);
    await fresh({ seed: row(g) }); await ready(); await b.ev(`__db.failWrite(1)`); await tick(f); await sleep(150);
    same("a refused tick: the error names the file, the old state shows", [await err(), (await see()).files[f][0], (await see()).head], [`Could not save the viewed tick of ${f}: stub: write refused`, false, says(1)]);
    await tick(f); await sleep(150); same("clicked again it is saved, and the error goes", [await err(), (await see()).files[f][0]], ["", true]);
    await b.ev(`__db.failWrite(1)`); await tick(g); await sleep(150); same("a refused untick leaves it ticked", [await err(), (await see()).files[g][0]], [`Could not remove the viewed tick of ${g}: stub: write refused`, true]);
    await b.ev(`__db.failWrite(1)`); await mark(); await sleep(150); same("a refused node mark", [await err(), (await see()).node[0]], ["Could not save the read mark of A1: stub: write refused", "false"]);
    await fresh({ snapshotLag: 500 }); await ready(); await b.ev(`__db.failAfter(1)`); await tick(f); await sleep(100); same("the answer is lost, no snapshot yet: an error, and unticked as far as the page knows", [(await see()).files[f][0], /answer was lost/.test(await err())], [false, true]);
    await sleep(700); same("the snapshot has it: ticked, and the error goes", [(await see()).files[f][0], await err()], [true, ""]);
    await tick(f); await sleep(900); same("so the next click takes it off", [(await see()).files[f][0], await docs()], [false, {}]);
    await b.ev(`__db.failAfter(1)`); await tick(f); await sleep(100); await tick(f); await sleep(1300); same("clicked again before that snapshot: ticked, one doc, no error", [(await see()).files[f][0], Object.keys(await docs()).length, await err()], [true, 1, ""]);
    await fresh(); await ready(); await b.ev(`__db.slow("marks/", 50); __db.failAfter(1)`); await tick(f); await sleep(150); same("the answer is lost, its snapshot is in: it was saved, so no error", [(await see()).files[f][0], await err()], [true, ""]);
    await b.ev(`__db.failAfter(1, "timeout", ".", 600)`); await mark(); await sleep(150); same("it lands only after its error: not marked, an error", [(await see()).node[0], /answer was lost/.test(await err())], ["false", true]);
    await sleep(700); same("then it is in: marked, no error", [(await see()).node[0], await err()], ["true", ""]);
    await fresh(); await ready(); await b.ev(`__db.failWrite(1)`); await tick(f); await sleep(100); await b.ev(`__db.put(${q(M + fileMark("A1", f))}, ${q({ node: "A1", path: f, ...sides.A1[f], at: 7 })})`); await sleep(100); ok("another tab's tick is not this one's: the error stays", /write refused/.test(await err()));
    await tick(f); await sleep(100); same("a later click on the same file that is saved ends the error, whatever it asked", [(await see()).files[f][0], await err()], [false, ""]);
    await fresh(); await ready(); await b.ev(`__db.failWrite(1, "unavailable")`); await tick(f); await sleep(1100); same("a write the service could not take is made once more", [(await see()).files[f][0], await err()], [true, ""]);

    await fresh({ snapshotLag: 500, seed: row(g) }); await ready(); await b.ev(`__db.slow("marks/", 100)`); for (const [p, was] of [[f, false], [g, true]]) { await b.ev(`__db.failWrite(1)`); await tick(p); await sleep(200); same(`a refused click on ${p}, its snapshots late: the old state shows with the error`, [(await see()).files[p][0], /write refused/.test(await err())], [was, true]); }
    await sleep(3500); same("and stays", [(await see()).files[f][0], (await see()).files[g][0]], [false, true]);

    // ---- a republish while writes are out, or on other commits; a reload
    const again = async (opts = {}) => { const hotData = await b.ev(`JSON.parse(JSON.stringify(__db.snap()))`), seed = await b.ev(`__db.docs("")`); await fresh({ hot: true, hotData, seed, ...opts }); await ready(); await sleep(300); };
    await fresh({ hot: true, seed: row(g) }); await ready(); await b.ev(`__db.slow("marks/", 800)`); await tick(f); await tick(g); await mark(); await sleep(50); await again();
    same("republished during three writes: the new page writes them", [(await see()).files[f][0], (await see()).files[g][0], (await see()).node[0], Object.keys(await docs()).sort()], [true, false, "true", [fileMark("A1", f), nodeMark("A1")].sort()]);
    await again(); same("republished with the same tips: the marks stay, and nothing is written again", [(await see()).head, (await see()).node[0], await b.ev(`__db.log.length`)], [says(1), "true", 0]);
    await fresh({ hot: true, hotData: { sel: "A1", marks: { [fileMark("A1", f)]: { node: "A1", path: f, old: X, new: X, at: 1 }, [fileMark("A1", g)]: { node: "A1", path: g, old: 5 }, zz: { node: "A1", tips: {}, at: 1 }, [nodeMark("ZZ")]: { node: "ZZ", tips: {}, at: 1 }, x: 7 } } }); await ready(); await sleep(200);
    same("a kept click made on other blobs is written as it was, and shown stale; anything else in the saved state is ignored", [Object.keys(await docs()), (await see()).files[f][0], await err()], [[fileMark("A1", f)], "mixed", ""]);
    await fresh({ hot: true, hang: true, hotData: { sel: "A1", marks: { [nodeMark("A1")]: null } } }); await sleep(100); same("republished again before the db answers: the click is still kept", await b.ev(`__db.snap().marks`), { [nodeMark("A1")]: null });
    await fresh({ seed: { ...row(f), ...nodeRow("ZZ", { ZZ: X }) } }); await ready(); same("a mark of a node that is gone is left alone, and shown nowhere", [(await see()).head, Object.keys(await docs()).length, await b.ev(`document.getElementById("note").textContent`)], [says(1), 2, ""]);
    await fresh({ seed: { ...row(f), [M + "f_A1_q"]: { node: "A1", path: "q", old: 1 } } }); await ready(); ok("a row of the wrong shape is told", /^1 row in the database had an unexpected shape/.test(await b.ev(`document.getElementById("note").textContent`)));

    // ---- what is not known is never 'not viewed'
    const files = Object.fromEntries(Object.keys(N).map(id => [id, `${total(id)} file${total(id) > 1 ? "s" : ""}`])), closed = async (what, note) => { const v = await see(); same(`${what}: everything is off, with a note, and no count is claimed`, [v.off, note.test(v.note) || v.note, v.head, v.books, v.node[1]], [true, true, files.A1, files, ""]); };
    await fresh({ readDelay: { pattern: "marks$", ms: 1200 }, seed: row(f) }); await upto(`document.documentElement.dataset.db === "ok"`, "db"); await sleep(100); await closed("while the marks are read", /^Loading your read marks/);
    ok("the rest of the page does not wait for them", !(await b.ev(`document.querySelector(".vbtns button").disabled`))); await ready(); same("then they show", (await see()).head, says(1));
    await fresh({ noDb: true }); await upto(`document.documentElement.dataset.db === "none"`, "no db"); await closed("no db capability", /^Read marks need the database capability/);
    await fresh({ userError: "throw" }); await upto(`document.documentElement.dataset.db === "none"`, "no user"); await closed("a failing user capability", /^Read marks need to know who you are, and this page cannot tell/); same("nothing is written anywhere", await b.ev(`__db.log.length`), 0);
    for (const o of [{ uid: null }, { userId: "null" }]) { await fresh(o); await upto(`document.documentElement.dataset.db === "none"`, "no user id"); await closed("no user id " + q(o), /^Read marks need to know who you are, and this page cannot tell/); }
    await fresh({ canWrite: false, seed: row(f) }); await upto(`document.documentElement.dataset.db === "view"`, "view only"); await sleep(100); await closed("a reader who may only view", /^You can view this review, but not save read marks on it\.$/); await mark(); await tick(f); await sleep(100); same("and nothing is written", await b.ev(`__db.log.length`), 0);
    const ENDED = /^Your read marks could not be read, or stopped updating: reload the page to see and set them\.$/;
    await fresh({ failRead: "marks$", seed: row(f) }); await upto(`/reload the page/.test(document.getElementById("readnote").textContent)`, "the error"); await closed("the read is refused", ENDED); ok("and the error shows", /read refused/.test(await err()));
    await fresh({ seed: row(f) }); await ready(); same("ticked", (await see()).head, says(1)); await b.ev(`__db.endRead("marks$")`); await sleep(100); await closed("the marks' listener ends", ENDED); ok("the drafts and Submit do not mind", !(await b.ev(`document.querySelector(".vbtns button").disabled`)));
    await fresh({ hangRead: "marks$", seed: row(f) }); await upto(`/could not be read/.test(document.getElementById("readnote").textContent)`, "the 10 s limit", 12000); await closed("the read never answers", /could not be read/);
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); }
  if (fails.size) { console.error("marks.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("marks.js ok");
})();
