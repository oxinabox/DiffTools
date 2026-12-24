// Verdicts in chromium against the db stub: node verdict.js PAGE.html. PAGE is the built example page. Checked, each in a fresh page:
//  - the panel: a labelled group of three buttons (Approve, Changes, Comment) and a Blocking checkbox, one pressed at most, one roving Tab stop, the arrows change it
//    (Alt, Ctrl and Meta with an arrow are left to the browser), accessible names; Blocking is off for approve and for no verdict; another node shows its own verdict;
//  - what is written: a draft under data/users/<id>/lists/drafts (never review/), Submit writes the verdict rows first and the marker last, with only a verdict too;
//    the counter and the leave-page warning count verdict drafts; a pending step has no verdict; a verdict change moves no comment and outdates none;
//  - stale: a submitted verdict whose tips differ (the node's, an ancestor's, an ancestor gone) is still shown and pressed, says "stale: set at X, now Y", and
//    Confirm again makes a draft with the current tips; a draft is shown on top of a submitted verdict; another tab's submitted verdict arrives at any moment;
//  - tone: the book's colour comes from the verdict only ("agent says: ..." is text); no db, a failing user capability, and reads that never answer leave the buttons off with a note.
// Exits 1 and lists every failure.
const { launch } = require("./cdp"), clock = require("./clock"), fx = require("./commentfx");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: verdict.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, DR = "data/users/u1/lists/drafts/";

const panel = `(() => { const v = document.getElementById("verdict"); if (!v) return null; const bs = [...v.querySelectorAll(".vbtns button")];
  return { pressed: bs.filter(x => x.getAttribute("aria-pressed") === "true").map(x => x.dataset.v), tabs: bs.map(x => x.tabIndex), off: bs.every(x => x.disabled), blocking: v.querySelector("#vblock").checked, blockOff: v.querySelector("#vblock").disabled,
    state: v.querySelector("#vstate").textContent, confirm: !v.querySelector("#vconfirm").hidden, clear: !v.querySelector("#vclear").hidden, stale: v.classList.contains("stale") }; })()`;
const book = id => `(() => { const b = document.getElementById("book-${id}"), s = document.getElementById("seal-${id}"); return { cls: [...b.classList].sort().join(" "), seal: s && !s.hidden ? s.innerText.replace(/\\s+/g, " ").trim() : null, st: b.querySelector(".st").textContent }; })()`;
const key = async (b, k, code, vk, modifiers = 0) => { for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, modifiers }); };
const ARROW = { Left: ["ArrowLeft", 37], Right: ["ArrowRight", 39], Up: ["ArrowUp", 38], Down: ["ArrowDown", 40] };   // [key and code, virtual key code]

(async () => {
  const b = await launch(), sleep = ms => b.pass(ms), fails = new Set(), fail = (...p) => fails.add(p.join(" ")); let script; await clock.install(b);   // every wait below is on the page's clock (clock.js)
  const same = (where, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(where + `: got ${q(got)}, wanted ${q(want)}`); };
  const ok = (where, c) => { if (!c) fail(where); };
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  const fresh = async (opts = {}, width = 1366) => {
    if (script) await b.cmd("Page.removeScriptToEvaluateOnNewDocument", { identifier: script });
    script = await fx.install(b, opts); await b.open(page, width);
  };
  const upto = async (expr, what, ms = 3000) => { try { await fx.until(b, expr, what, ms); return true; } catch (e) { fail(e.message); return false; } };
  const ready = () => upto(`document.documentElement.dataset.db === "ok" && document.getElementById("verdict") && !document.querySelector(".vbtns button").disabled`, "the verdict panel, enabled");
  const press = v => b.ev(`document.querySelector('.vbtns button[data-v="${v}"]').click()`);
  const docs = p => b.ev(`__db.docs(${q(p)})`);
  const data = () => b.ev(`JSON.parse(document.getElementById("data").textContent)`);
  const select = id => b.ev(`document.getElementById("book-${id}").click()`);
  try {
    // ---- markup, roving Tab stop, keys, accessible names
    await fresh(); await ready();
    const D = await data(), tipOf = id => D.nodes.find(n => n.id === id).tip;
    same("no verdict: nothing pressed, the first button is the one Tab stop, Blocking is off", await b.ev(panel), { pressed: [], tabs: [0, -1, -1], off: false, blocking: false, blockOff: true, state: "No verdict yet.", confirm: false, clear: false, stale: false });
    const ax = (await b.cmd("Accessibility.getFullAXTree")).nodes.filter(n => !n.ignored).map(n => [n.role?.value, n.name?.value]);
    for (const [role, name] of [["group", "Verdict on A1"], ["button", "Approve"], ["button", "Changes"], ["button", "Comment"], ["checkbox", "Blocking"]]) ok(`accessible name: ${role} "${name}" is missing from the accessibility tree`, ax.some(([r, n]) => r === role && n === name));
    same("the three buttons are inside the labelled group", await b.ev(`(() => { const g = document.querySelector(".vbtns"); return [g.getAttribute("role"), document.getElementById(g.getAttribute("aria-labelledby")).textContent, g.querySelectorAll("button").length, [...g.querySelectorAll("button")].map(x => x.getAttribute("aria-pressed"))]; })()`), ["group", "Verdict on A1", 3, ["false", "false", "false"]]);
    same("the book of a node with no verdict is neutral, whatever the agent's state says, and the state reads 'agent says: ...'", await b.ev(book("A1")), { cls: "book idle sel", seal: null, st: "agent says: verified" });
    ok("the node header says what the agent says", /agent says: verified/.test(await b.ev(`document.querySelector("section.node > header p").textContent`)));
    await press("changes"); await upto(`document.querySelector('.vbtns button[data-v="changes"]').getAttribute("aria-pressed") === "true"`, "Changes pressed");
    same("Changes set: it is pressed, the one Tab stop, Blocking can be ticked, the state says draft", [await b.ev(`(p => [p.pressed, p.tabs, p.blockOff, p.state, p.clear])(${panel})`)], [[["changes"], [-1, 0, -1], false, "Draft, not submitted.", true]]);
    await b.ev(`document.getElementById("vblock").click()`); await upto(`document.getElementById("vblock").checked`, "Blocking ticked");
    const d1 = Object.values(await docs(DR));
    same("one private draft with the verdict, blocking and the tips of A1", d1.map(d => [d.kind, d.node, d.verdict, d.blocking, d.tips, d.author]), [["verdict", "A1", "changes", true, { A1: tipOf("A1") }, "u1"]]);
    same("the counter and Submit count the verdict draft", await b.ev(`[document.getElementById("count").textContent, document.getElementById("submit").disabled]`), ["1 verdict, not submitted", false]);
    same("the book takes the verdict's tone and a seal, with its label inside it", await b.ev(book("A1")), { cls: "book sealed sel warn", seal: "Changes blocking", st: "agent says: verified" });
    await press("approve"); await upto(`document.querySelector('.vbtns button[data-v="approve"]').getAttribute("aria-pressed") === "true"`, "Approve pressed");
    same("approve is never blocking: the box is cleared and off, the draft says so", [await b.ev(`(p => [p.blocking, p.blockOff])(${panel})`), Object.values(await docs(DR)).map(d => [d.verdict, d.blocking])], [[false, true], [["approve", false]]]);
    same("one draft per node: setting again replaced it", Object.keys(await docs(DR)), [DR + "v-A1"]);
    await b.ev(`document.querySelector('.vbtns button[data-v="approve"]').focus()`);
    for (const [k, want] of [["Right", "changes"], ["Down", "comment"], ["Right", "approve"], ["Left", "comment"], ["Up", "changes"]]) {
      await key(b, ARROW[k][0], ARROW[k][0], ARROW[k][1]); await upto(`document.querySelector('.vbtns button[data-v="${want}"]').getAttribute("aria-pressed") === "true"`, `${k} gives ${want}`);
      ok(`after ${k} the focus is on ${want}`, await b.ev(`document.activeElement.dataset.v`) === want);
    }
    await key(b, "ArrowRight", "ArrowRight", 39, 1); await sleep(300);   // Alt+Right: the browser's, not ours
    same("Alt+Right changes nothing (and focus stays)", [(await b.ev(panel)).pressed, await b.ev(`document.activeElement.dataset.v`)], [["changes"], "changes"]);
    for (const m of [2, 4]) { await key(b, "ArrowRight", "ArrowRight", 39, m); await sleep(150); }
    same("Ctrl+Right and Meta+Right change nothing", (await b.ev(panel)).pressed, ["changes"]);
    same("only the pressed button is a Tab stop after the arrows", (await b.ev(panel)).tabs, [-1, 0, -1]);
    same("a clear removes the draft: back to no verdict", await (async () => { await b.ev(`document.getElementById("vclear").click()`); await upto(`document.querySelectorAll(".cmt, .vbtns [aria-pressed=true]").length === 0`, "the draft cleared"); return [Object.keys(await docs(DR)), (await b.ev(panel)).state]; })(), [[], "No verdict yet."]);

    // ---- another node shows its own verdict; a pending step has none
    await press("comment"); await upto(`document.querySelector('.vbtns button[data-v="comment"]').getAttribute("aria-pressed") === "true"`, "Comment on A1");
    await select("A2"); await upto(`document.getElementById("node-A2")`, "node A2");
    same("selecting another node shows that node's verdict (none), not A1's", [(await b.ev(panel)).pressed, await b.ev(`document.querySelector(".vbtns").getAttribute("aria-label") ?? document.getElementById("vh").textContent`)], [[], "Verdict on A2"]);
    await press("changes"); await upto(`document.querySelector('.vbtns button[data-v="changes"]').getAttribute("aria-pressed") === "true"`, "Changes on A2");
    await select("A1"); await upto(`document.getElementById("node-A1")`, "node A1");
    same("back on A1: its own verdict (Comment), and each book has its seal", [(await b.ev(panel)).pressed, (await b.ev(book("A1"))).seal, (await b.ev(book("A2"))).seal, (await b.ev(book("B1"))).seal], [["comment"], "Comment", "Changes", null]);
    same("a pending step has no verdict control, no seal and no draft", await b.ev(`[document.querySelector("#book-D button, #book-D input"), document.getElementById("seal-D"), document.getElementById("node-D")]`), [null, null, null]);
    same("two drafts are counted, and none is under review/", [await b.ev(`document.getElementById("count").textContent`), Object.keys(await docs("review/"))], ["2 verdicts, not submitted", []]);
    const warn = `(() => { const e = new Event("beforeunload", { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; })()`;
    ok("leaving with verdict drafts asks first", await b.ev(warn) === true);

    // ---- a comment next to the verdicts: a verdict change never moves or outdates it
    await fx.comment(b, "a", 1, "A comment that stays where it is.");
    const place = `(() => ({ at: document.querySelector(".cmt").closest(".cmts").previousElementSibling.id, outdated: document.getElementById("outdated").hidden, n: document.querySelectorAll(".cmt").length }))()`, before = await b.ev(place), keyBefore = Object.values(await docs(DR)).find(d => d.body)?.key;
    await press("approve"); await upto(`document.querySelector('.vbtns button[data-v="approve"]').getAttribute("aria-pressed") === "true"`, "Approve");
    await press("changes"); await upto(`document.querySelector('.vbtns button[data-v="changes"]').getAttribute("aria-pressed") === "true"`, "Changes");
    same("the comment sits on the same row, nothing is outdated", [await b.ev(place), Object.values(await docs(DR)).find(d => d.body)?.key], [before, keyBefore]);

    // ---- Submit: verdict rows, then comments, then the marker; the drafts go
    const log0 = await b.ev(`__db.log.length`);
    await b.ev(`document.getElementById("submit").click()`);
    await upto(`document.querySelectorAll(".cmt.sent").length === 1 && document.getElementById("count").textContent === "No drafts, nothing to submit"`, "the batch sent");
    const w = (await b.ev(`__db.log.slice(${log0}).map(x => x.op + " " + x.path.replace(/^review\\/[^/]+/, "review/B"))`));
    same("write order: the verdict rows, the comment row, the marker, and only then the drafts' deletes", w.slice(0, 4), ["set review/B/verdicts/A1", "set review/B/verdicts/A2", "set review/B/comments/" + (w[2] || "").split("/").pop(), "set review/B"]);
    ok("the drafts are deleted after the marker: " + w.join(" | "), w.slice(4).every(x => x.startsWith("delete data/users/u1/lists/drafts/")) && w.length === 7);
    const rows = Object.entries(await docs("review/")).filter(([p]) => /verdicts/.test(p)).map(([p, d]) => [p.split("/").pop(), d.verdict, d.blocking, d.author, "kind" in d, typeof d.batch, typeof d.sent]);
    same("the shared rows carry the verdict, who, the batch and when it was sent, no kind", rows, [["A1", "changes", false, "u1", false, "string", "number"], ["A2", "changes", false, "u1", false, "string", "number"]]);
    same("after Submit the verdict shows as submitted by you, not stale", (await b.ev(`(p => [p.pressed, p.state, p.stale, p.clear])(${panel})`)), [["changes"], "Submitted by you.", false, false]);
    ok("with nothing left to send, leaving does not ask", await b.ev(warn) === false);

    // ---- Submit with a verdict only works; with nothing it is off
    await fresh(); await ready();
    same("nothing to send: Submit is off", await b.ev(`document.getElementById("submit").disabled`), true);
    await select("B1"); await upto(`document.getElementById("node-B1")`, "B1"); await press("comment"); await upto(`document.getElementById("submit").disabled === false`, "Submit on for a verdict alone");
    await b.ev(`document.getElementById("submit").click()`); await upto(`document.getElementById("count").textContent === "No drafts, nothing to submit"`, "the verdict-only batch");
    const only = (await b.ev(`__db.log.map(x => x.path.replace(/^review\\/[^/]+/, "review/B"))`));
    same("a batch of one verdict: the row, the marker, the draft's delete", only.filter(p => !p.startsWith("data/")), ["review/B/verdicts/B1", "review/B"]);
    same("the marker counts it", Object.entries(await docs("review/")).filter(([p]) => /^review\/[^/]+$/.test(p)).map(([, d]) => [d.status, d.count, d.verdicts]), [["submitted", 0, 1]]);

    // ---- stale: a submitted verdict set on other tips is remembered and shown, and can be confirmed again
    const old = (node, tips, verdict = "approve", extra = {}) => ({ [`review/bx/verdicts/${node}`]: { node, verdict, blocking: false, tips, author: "u2", at: 5, batch: "bx", sent: 6, ...extra } }), mark = { "review/bx": { status: "submitted", count: 0, verdicts: 1, at: 6 } };
    await fresh({ seed: { ...old("B1", { B1: "0".repeat(40), A1: tipOf("A1") }, "approve"), ...old("C1", { C1: tipOf("C1"), B1: tipOf("B1"), A2: tipOf("A2"), A1: "1".repeat(40) }, "changes", { blocking: true }), ...old("A2", { A2: tipOf("A2"), A1: tipOf("A1"), Z9: "2".repeat(40) }), ...old("A1", { A1: tipOf("A1") }, "approve"), ...mark } }); await ready();
    same("a verdict on the current tips is not stale", [(await b.ev(panel)).pressed, (await b.ev(panel)).stale, (await b.ev(book("A1"))).seal], [["approve"], false, "Approved"]);
    await select("B1"); await upto(`document.getElementById("node-B1")`, "B1");
    const s = await b.ev(panel);
    same("the node's tip changed: the old verdict is still pressed, the label says where it was set and what it is now, Confirm again is there", [s.pressed, s.stale, s.confirm, s.clear], [["approve"], true, true, false]);
    ok("the stale label: " + s.state, s.state.includes(`stale: set at ${"0".repeat(9)}, now ${tipOf("B1").slice(0, 9)}`) && s.state.includes("Submitted by u2"));
    same("the book keeps the tone, dimmed, with a seal that says stale", (await b.ev(book("B1"))), { cls: "book ok sealed sel stale", seal: "Approved stale", st: "agent says: " + (D.nodes.find(n => n.id === "B1").state) });
    await select("C1"); await upto(`document.getElementById("node-C1")`, "C1");
    const c = await b.ev(panel);
    same("an ancestor's tip changed: changes and blocking are remembered, stale, with the ancestor named", [c.pressed, c.blocking, c.stale, c.state.includes(`stale: A1: set at ${"1".repeat(9)}, now ${tipOf("A1").slice(0, 9)}`), (await b.ev(book("C1"))).seal], [["changes"], true, true, true, "Changes blocking stale"]);
    await select("A2"); await upto(`document.getElementById("node-A2")`, "A2");
    const g = await b.ev(panel);
    same("an ancestor that is gone from the stack: stale, 'no longer an ancestor'", [g.pressed, g.stale, /Z9: set at 222222222, no longer an ancestor/.test(g.state)], [["approve"], true, true]);
    await select("B1"); await upto(`document.getElementById("node-B1")`, "B1"); await b.ev(`document.getElementById("vconfirm").click()`);
    await upto(`!document.getElementById("vconfirm").offsetParent`, "Confirm again taken");
    const dB = Object.values(await docs(DR));
    same("Confirm again: a draft with the same verdict and the current tips; the page shows it on top as a draft, fresh", [dB.map(d => [d.node, d.verdict, d.blocking, d.tips]), (await b.ev(panel)).state, (await b.ev(panel)).stale], [[["B1", "approve", false, { B1: tipOf("B1"), A1: tipOf("A1") }]], "Draft, not submitted.", false]);
    same("the stale shared row was not touched", Object.keys(await docs("review/")).sort(), ["review/bx", "review/bx/verdicts/A1", "review/bx/verdicts/A2", "review/bx/verdicts/B1", "review/bx/verdicts/C1"]);

    // ---- whatever a row holds is text: an author and a tip id with markup in them show as characters
    const EVIL = "<img src=x onerror=window.__pwn=1>";
    await fresh({ seed: { ...old("A1", { A1: tipOf("A1"), [EVIL]: "x" }, "changes", { author: EVIL }), ...mark } }); await ready();
    same("hostile author and tip names are shown as text, and run nothing", [await b.ev(`document.querySelectorAll("#verdict img, #diagram img, #verdict b, #verdict i").length`), await b.ev(`typeof window.__pwn`), (await b.ev(panel)).state.includes(`Submitted by ${EVIL}.`), (await b.ev(panel)).state.includes(`${EVIL}: set at x, no longer an ancestor`)], [0, "undefined", true, true]);

    // ---- another tab: a verdict submitted at any moment shows, a draft stays on top of it
    await fresh(); await ready();
    await b.ev(`__db.put("review/bt/verdicts/A1", { node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: 9, batch: "bt", sent: 10 }); __db.put("review/bt", { status: "submitted", count: 0, verdicts: 1, at: 10 })`);
    await upto(`document.querySelector('.vbtns button[data-v="changes"]').getAttribute("aria-pressed") === "true"`, "the other tab's verdict");
    same("the other tab's submitted verdict shows with its author", [(await b.ev(panel)).state, (await b.ev(book("A1"))).seal], ["Submitted by u2.", "Changes blocking"]);
    await press("approve"); await upto(`document.querySelector('.vbtns button[data-v="approve"]').getAttribute("aria-pressed") === "true"`, "my draft on top");
    await b.ev(`__db.put("review/bt2/verdicts/A1", { node: "A1", verdict: "comment", blocking: false, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: 20, batch: "bt2", sent: 21 }); __db.put("review/bt2", { status: "submitted", count: 0, verdicts: 1, at: 21 })`); await sleep(400);
    same("a newer submitted verdict does not push my draft off the top", [(await b.ev(panel)).pressed, (await b.ev(panel)).state], [["approve"], "Draft, not submitted."]);
    await b.ev(`document.getElementById("vclear").click()`); await upto(`document.querySelector('.vbtns button[data-v="comment"]').getAttribute("aria-pressed") === "true"`, "without a draft, the newest submitted batch shows");
    same("without my draft the newest submitted batch's verdict is current", (await b.ev(panel)).state, "Submitted by u2.");
    await b.ev(`__db.put("data/users/u1/lists/drafts/v-A1", { kind: "verdict", node: "A1", verdict: "changes", blocking: false, tips: { A1: ${q(tipOf("A1"))} }, author: "u1", at: 30 })`);
    await upto(`document.querySelector('.vbtns button[data-v="changes"]').getAttribute("aria-pressed") === "true"`, "a draft written by another tab", 4000);   // the page believes its own delete for 3 s (ACK_MS)
    same("a draft another tab wrote shows on top too", (await b.ev(panel)).state, "Draft, not submitted.");

    // ---- a draft older than what I submitted (an old write that landed late, say): it says so, and offers Discard; not when the times do not prove it
    const mineAt = (at, author = "u1") => ({ ...old("A1", { A1: tipOf("A1") }, "changes", { blocking: true, author, at, sent: 60 }), ...mark, [DR + "v-A1"]: { kind: "verdict", node: "A1", verdict: "approve", blocking: false, tips: { A1: "0".repeat(40) }, author: "u1", at: 30 } }), countOf = () => b.ev(`document.getElementById("count").textContent`);
    await fresh({ seed: mineAt(50) }); await ready(); const od = await b.ev(panel);
    ok("an older draft names the verdict that was submitted: " + od.state, od.state.startsWith("Draft, not submitted. You have already submitted changes, blocking, with a later time than this draft"));
    same("it is still the draft that shows, and Discard is what is offered, not Confirm again", [od.pressed, od.clear, od.confirm], [["approve"], true, false]);
    same("the bar says it too, whichever node is shown", [await countOf(), (await select("B1"), await sleep(50), await countOf())], Array(2).fill("1 verdict, not submitted (dated before what you submitted: A1)"));
    await select("A1"); await sleep(50); await b.ev(`document.getElementById("vclear").click()`); await sleep(300); same("discarded: the submitted one shows", [(await b.ev(panel)).pressed, (await b.ev(panel)).state, await countOf()], [["changes"], "Submitted by you.", "No drafts, nothing to submit"]);
    await press("approve"); await sleep(300); same("a verdict set now is no older draft", [(await b.ev(panel)).state, await countOf()], ["Draft, not submitted.", "1 verdict, not submitted"]);
    await fresh({ seed: mineAt(50) }); await ready(); await press("approve"); await sleep(300); same("nor is the same one pressed again", [(await b.ev(panel)).pressed, (await b.ev(panel)).state, await countOf()], [["approve"], "Draft, not submitted.", "1 verdict, not submitted"]);
    for (const [why, seed] of [["submitted before the draft was made", mineAt(20)], ["another reviewer's", mineAt(50, "u2")]]) { await fresh({ seed }); await ready(); same("nothing is said of one " + why, [/already submitted/.test((await b.ev(panel)).state), await countOf()], [false, "1 verdict, not submitted"]); }

    // ---- tone: only the person's verdict colours a book (the example's A1 says 'verified', tone ok, in its stack.json)
    await fresh(); await ready();
    same("all books start neutral although the stack names a tone and a state for each", await b.ev(`[...document.querySelectorAll("#diagram button.book")].map(x => [...x.classList].sort().join(" "))`), ["book idle sel", "book idle", "book idle", "book idle"]);

    // ---- quick clicks while a write is out: the last click wins, and the page shows what was asked for
    const st = async () => JSON.stringify([Object.values(await docs(DR)).map(d => [d.verdict, d.blocking]), (await b.ev(panel)).pressed, (await b.ev(panel)).blocking]);
    const slowed = async (first, ...rest) => {
      await fresh(); await ready(); await press(first); await upto(`document.querySelector('.vbtns button[data-v="${first}"]').getAttribute("aria-pressed") === "true"`, first + " pressed"); await sleep(200);
      await b.ev(`__db.slow("^data/", 150)`); for (const f of rest) { await f(); await sleep(30); } await sleep(1100); return st();
    };
    const tick = () => b.ev(`document.getElementById("vblock").click()`), clear = () => b.ev(`document.getElementById("vclear").click()`);
    same("approve, then Changes, then Approve again within the write: Approve, not Changes", await slowed("approve", () => press("changes"), () => press("approve")), q([[["approve", false]], ["approve"], false]));
    same("changes, then Approve, then Changes again: Changes, not a false approval", await slowed("changes", () => press("approve"), () => press("changes")), q([[["changes", false]], ["changes"], false]));
    same("comment, then Changes, then the Blocking box: Changes and blocking", await slowed("comment", () => press("changes"), tick), q([[["changes", true]], ["changes"], true]));
    same("approve, then Changes, then Comment, then Discard: no draft is left", await slowed("approve", () => press("changes"), () => press("comment"), clear), q([[], [], false]));
    await fresh(); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.slow("^data/", 150)`); await b.ev(`document.querySelector('.vbtns [data-v=approve]').focus()`);
    await key(b, "ArrowRight", "ArrowRight", 39); await sleep(30); await key(b, "ArrowLeft", "ArrowLeft", 37); await sleep(1100);
    same("the arrow Right, then Left within the write: Approve, with the focus on it", [await st(), await b.ev(`document.activeElement.dataset.v`)], [q([[["approve", false]], ["approve"], false]), "approve"]);
    await fresh(); await ready(); await b.ev(`__db.slow("^data/", 300)`); await press("changes");
    same("a click shows at once what it asked for (the write is still out)", [(await b.ev(panel)).pressed, await b.ev(`document.getElementById("seal-A1").hidden`), Object.keys(await docs(DR)).length], [["changes"], false, 0]);
    await sleep(900);

    // ---- Submit does not delete a verdict draft another tab wrote meanwhile
    await fresh(); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.slow("^review/", 300)`); await b.ev(`document.getElementById("submit").click()`); await sleep(100);
    await b.ev(`__db.put(${q(DR + "v-A1")}, { kind: "verdict", node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u1", at: Date.now() + 5 })`); await sleep(1500);
    same("another tab's newer draft of the node survives this tab's Submit, and is the one shown", [Object.values(await docs(DR)).map(d => [d.verdict, d.blocking]), (await b.ev(panel)).pressed, (await b.ev(panel)).state, Object.keys(await docs("review/")).length],
      [[["changes", true]], ["changes"], "Draft, not submitted.", 2]);
    same("and what this tab sent is in the batch", Object.values(await docs("review/")).filter(d => d.node).map(d => [d.verdict, d.blocking]), [["approve", false]]);

    // ...and when the snapshot of this tab's own last write is late, the older version it still lists is this tab's, not another's
    await fresh({ snapshotLag: 500 }); await ready(); await press("approve"); await sleep(900); await press("changes"); await sleep(100); await b.ev(`document.getElementById("submit").click()`); await sleep(150);
    const sent = async () => [(await b.ev(panel)).pressed, (await b.ev(panel)).state, (await b.ev(book("A1"))).seal, await b.ev(`document.getElementById("count").textContent`)];
    same("Submit before the snapshot of the last click: what was sent shows, not the older version and not 'no verdict'", await sent(), [["changes"], "Submitted by you.", "Changes", "No drafts, nothing to submit"]);
    await sleep(900);
    same("and its draft is deleted, and what was sent still shows", [Object.keys(await docs(DR)), await sent()], [[], [["changes"], "Submitted by you.", "Changes", "No drafts, nothing to submit"]]);

    // ---- between Submit and the shared rows' snapshot the submitted verdict stays
    await fresh({ readDelay: { pattern: "verdicts$", ms: 2500 } }); await ready(); await press("approve"); await sleep(300); await b.ev(`document.getElementById("submit").click()`); await sleep(150);
    // (the panel may add that it is still loading: the read is out)
    same("Submit while the new batch's verdicts are slow to read: approved, at once", (s => [s[0], s[1].startsWith("Submitted by you."), s[2], s[3]])(await sent()), [["approve"], true, "Approved", "No drafts, nothing to submit"]);
    same("and the book has its tone", /\bok\b/.test((await b.ev(book("A1"))).cls), true);
    await sleep(600);
    same("and while that read is out", [(await sent())[0], (await sent())[2], /No verdict yet/.test((await sent())[1])], [["approve"], "Approved", false]);
    await b.ev(`__db.put(${q(DR + "v-A1")}, { kind: "verdict", node: "A1", verdict: "changes", blocking: false, tips: { A1: ${q(tipOf("A1"))} }, author: "u1", at: Date.now() + 5 })`); await sleep(100);
    same("a draft another tab writes meanwhile shows on top", [(await b.ev(panel)).pressed, (await b.ev(panel)).state.startsWith("Draft, not submitted."), (await b.ev(book("A1"))).seal], [["changes"], true, "Changes"]);

    // ---- submitted verdicts that are still being read are not 'no verdict'
    const seedV = { "review/bx": { status: "submitted", count: 0, verdicts: 1, at: 6, author: "u2" }, "review/bx/verdicts/A1": { node: "A1", verdict: "changes", blocking: true, tips: { A1: tipOf("A1") }, author: "u2", at: 5, batch: "bx", sent: 6 } };
    for (const [pattern, what] of [["verdicts$", "the verdicts"], ["^review$", "the list of batches"]]) {
      await fresh({ seed: seedV, readDelay: { pattern, ms: 2500 } }); await upto(`document.documentElement.dataset.db === "ok" && document.getElementById("verdict")`, "the panel");
      await sleep(400); same(`while ${what} are not read: it says it is loading, not 'no verdict', and the book is not sealed`, [/Loading submitted verdicts/.test((await b.ev(panel)).state), /No verdict yet/.test((await b.ev(panel)).state), (await b.ev(book("A1"))).seal], [true, false, null]);
      await upto(`/Submitted by u2/.test(document.getElementById("vstate").textContent)`, "the verdict, once read", 5000);
      same(`and once ${what} are read: the verdict shows`, [(await b.ev(panel)).pressed, (await b.ev(book("A1"))).seal, /Loading/.test((await b.ev(panel)).state)], [["changes"], "Changes blocking", false]);
    }
    await fresh({ seed: seedV, hangRead: "verdicts$" }); await upto(`document.documentElement.dataset.db === "ok" && document.getElementById("verdict")`, "the panel");
    await upto(`!document.getElementById("older").hidden`, "the 10 s limit of the verdicts read", 12000);
    same("a verdicts read that never answers: after 10 s the panel says that rows could not be loaded, so 'no verdict' is not claimed alone", (await b.ev(panel)).state, "No verdict yet. Some submitted rows could not be loaded, so this may not be the newest verdict.");
    const submitting = async () => [await b.ev(`document.getElementById("submit").disabled`), await b.ev(`document.getElementById("count").textContent`)];
    await press("approve"); await sleep(400);
    same("...and a verdict cannot be sent meanwhile: its order among them is unknown; the draft stays and the page says why", await submitting(), [true, "1 verdict, not submitted (not sent yet: the submitted verdicts could not be loaded, so this one could be ordered wrongly; press Retry)"]);
    await b.ev(`__db.hangRead(null); document.getElementById("retry").click()`); await sleep(400);
    same("after Retry has read them, Submit is on", await submitting(), [false, "1 verdict, not submitted"]);

    // ---- devices whose clocks differ
    const sentRows = async () => Object.values(await docs("review/")).filter(d => d.node).sort((x, y) => y.sent - x.sent).map(d => [d.verdict, d.blocking]);
    // a page that has seen a submitted verdict of its reader times the next one after it, whatever its clock says; `unseen`: it was not there yet
    const otherDraft = (verdict, blocking, skew, unseen) => b.ev(`__db.put(${q(DR + "v-A1")}, { kind: "verdict", node: "A1", verdict: ${q(verdict)}, blocking: ${blocking}, tips: { A1: ${q(tipOf("A1"))} }, author: "u1", at: Math.max(Date.now() + ${skew}, ...(${!!unseen} ? [] : Object.values(__db.docs("review/")).filter(d => d.node === "A1").map(d => d.at + 1))) })`);
    const submit = () => b.ev(`document.getElementById("submit").click()`);
    const now1 = async () => [(await b.ev(panel)).pressed, (await b.ev(panel)).state.split(".")[0], await b.ev(`document.getElementById("count").textContent`)];
    await fresh(); await ready(); await otherDraft("approve", false, 60000); await sleep(150); await submit(); await sleep(300); await press("changes"); await sleep(400);
    same("a draft from a device 60s ahead is submitted here, then Changes is set here: it shows and is counted", await now1(), [["changes"], "Draft, not submitted", "1 verdict, not submitted"]);
    ok("and the new draft's time is above the sent one's", Object.values(await docs(DR))[0].at > Object.values(await docs("review/")).find(d => d.node).at);
    await fresh(); await ready(); await press("approve"); await sleep(150); await submit(); await sleep(300); await otherDraft("changes", true, -60000); await sleep(400);
    same("Submit here, then a device 60s behind drafts Changes, blocking: it shows and is counted", await now1(), [["changes"], "Draft, not submitted", "1 verdict, not submitted"]);
    await fresh(); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.slow("^review/", 300)`); await submit(); await sleep(100); await otherDraft("changes", true, -60000, true); await sleep(1500);
    same("a device 60s behind drafts while this tab's Submit runs: that draft is not deleted, and what is said of it is its time", [Object.values(await docs(DR)).map(d => [d.verdict, d.blocking]), await now1()], [[["changes", true]], [["changes"], "Draft, not submitted", "1 verdict, not submitted (dated before what you submitted: A1)"]]);
    const ahead = { "review/bx": { status: "submitted", count: 0, verdicts: 1, at: Date.now() + 60000, author: "u2" }, "review/bx/verdicts/A1": { node: "A1", verdict: "approve", blocking: false, tips: { A1: tipOf("A1") }, author: "u2", at: Date.now() + 60000, batch: "bx", sent: Date.now() + 60000 } };
    await fresh({ seed: ahead }); await ready(); await press("changes"); await sleep(200); await b.ev(`document.getElementById("vblock").click()`); await sleep(300); await submit(); await sleep(400);
    same("an approval from a device 60s ahead is on the page; Changes, blocking submitted here is the current one", [await now1(), (await b.ev(panel)).blocking, (await sentRows())[0]], [[["changes"], "Submitted by you", "No drafts, nothing to submit"], true, ["changes", true]]);
    same("the marker carries the rows' time", await b.ev(`Object.entries(__db.docs("review/")).filter(([p, d]) => d.node && d.batch !== "bx").map(([, d]) => d.sent - __db.docs("review/")["review/" + d.batch].at)`), [0]);
    // a retried Submit keeps its time, unless a newer verdict has been seen in between
    const times = () => b.ev(`__db.log.filter(x => /verdicts\\/A1$/.test(x.path)).map(x => x.data.sent)`);
    await fresh(); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.failWrite(2)`); await submit(); await sleep(300); await submit(); await sleep(300);
    same("a retry of a failed Submit keeps the first time", (([x, y]) => x === y)(await times()), true);
    await fresh(); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.failWrite(2)`); await submit(); await sleep(300);
    await b.ev(`__db.put("review/bx/verdicts/A1", { node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: Date.now() + 60000, batch: "bx", sent: Date.now() + 60000 }); __db.put("review/bx", { status: "submitted", count: 0, verdicts: 1, at: Date.now() + 60000 })`);
    await sleep(300); await submit(); await sleep(400);
    same("another verdict arrives between the failed Submit and the retry: the retry, pressed after seeing it, is the current one", [(await now1())[0], (await sentRows())[0]], [["approve"], ["approve", false]]);
    await fresh({ seed: ahead, readDelay: { pattern: "verdicts$", ms: 2000 } }); await ready(); await press("changes"); await sleep(400);
    same("Submit waits while the submitted verdicts are read", await submitting(), [true, "1 verdict, not submitted (reading the submitted verdicts before a verdict can be sent)"]);
    await upto(`!document.getElementById("submit").disabled`, "Submit on once read", 4000); await submit(); await sleep(400);
    same("and then orders after them", (await sentRows())[0], ["changes", false]);
    // the lagging snapshot from before the verdict draft existed must not bring an older version of it back
    await fresh({ snapshotLag: 600 }); await ready();
    await b.ev(`__db.put(${q(DR + "d9")}, { node: "B1", commit: null, tip: "t", path: "a", side: "new", line: 1, text: "x", key: "k", body: "c", author: "u1", at: 1 })`);
    await press("approve"); await sleep(50); await press("changes"); await sleep(50); await submit();
    const came = new Set(); for (let i = 0; i < 80; i++) { came.add((await b.ev(panel)).pressed + " " + (await b.ev(panel)).state.split(".")[0]); await sleep(25); }
    same("under snapshot lag the older version never comes back after Submit", [...came].filter(x => /approve/.test(x)), []);

    // ---- a draft whose delete was lost does not come back after a reload or a republish: the submitted row has its node, author and time
    await fresh({ hot: true }); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.failWrite(3)`); await submit(); await sleep(400);
    const kept = await docs(""), hotData = await b.ev(`__db.snap()`);
    same("the delete was lost: the draft is still in the db", Object.keys(kept).filter(p => p.startsWith(DR)), [DR + "v-A1"]);
    for (const [opts, what] of [[{}, "a reload"], [{ hot: true, hotData }, "a republish"]]) {
      await fresh({ seed: kept, ...opts }); await ready(); await sleep(300);
      same(`after ${what} it is not a draft again`, [await now1(), await b.ev(`document.getElementById("vclear").hidden`), await b.ev(warn)], [[["approve"], "Submitted by you", "No drafts, nothing to submit"], true, false]);
    }

    // ---- a first Submit whose marker lands only after its error (the list read back does not have it, but does have a newer verdict): the retry is a new batch above it, the first left as it was
    const shared = () => b.ev(`__db.log.filter(x => x.path.startsWith("review/")).map(x => [x.path, x.data.sent ?? x.data.at])`);
    const kinds = l => l.map(([p]) => p.split("/")[2] ?? "marker"), batches = l => new Set(l.map(([p]) => p.split("/")[1]));
    await fresh({ snapshotLag: 900 }); await ready(); await press("approve"); await sleep(1100);
    await b.ev(`__db.put("review/bx/verdicts/A1", { node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: Date.now() + 60000, batch: "bx", sent: Date.now() + 60000 }); __db.put("review/bx", { status: "submitted", count: 0, verdicts: 1, at: Date.now() + 60000 })`);
    await sleep(600); await b.ev(`__db.failAfter(1, "timeout", "^review/[^/]+$", 1500)`); await submit(); await sleep(450);
    const first = (await shared());
    same("the newer verdict is read, the own marker is not in: Submit can be pressed again", [first.length, (await submitting())[0]], [1, false]);
    await submit(); await sleep(1500);
    const second = (await shared()).slice(first.length);
    same("the retry writes a new batch with a time above the newer verdict's, and finishes: the draft is gone", [kinds(second), batches([...first, ...second]).size, second[0]?.[1] > first[0][1] + 50000, Object.keys(await docs(DR)), (await submitting())[1], await b.ev(`document.getElementById("err").textContent`)],
      [["verdicts", "marker", "marker"], 2, true, [], "No drafts, nothing to submit", ""]);
    same("...and stays the verdict shown when the first marker lands late", (await now1())[0], ["approve"]);

    // ...and the same when the marker was refused: a new batch, its rows and marker with one time, the marker last
    await fresh(); await ready(); await press("approve"); await sleep(300); await select("B1"); await upto(`document.getElementById("node-B1")`, "B1"); await press("comment"); await sleep(300);
    await b.ev(`__db.failWrite(3)`); await submit(); await sleep(300);
    await b.ev(`__db.put("review/bx/verdicts/A1", { node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: Date.now() + 60000, batch: "bx", sent: Date.now() + 60000 }); __db.put("review/bx", { status: "submitted", count: 0, verdicts: 1, at: Date.now() + 60000 })`);
    await sleep(300); const was = (await shared()).length; await submit(); await sleep(400);
    const again = (await shared()).slice(was);
    same("a new batch: rows, then the marker, all with one time above the newer verdict's", [kinds(again), batches((await shared())).size, new Set(again.map(x => x[1])).size, again[0]?.[1] > Date.now() + 50000], [["verdicts", "verdicts", "marker"], 2, 1, true]);

    // ...but comments alone have no verdict to order: their retry keeps the batch, so they are not in two
    await fresh(); await ready(); await fx.comment(b, "a", 1, "Only a comment."); await b.ev(`__db.failWrite(2)`); await submit(); await sleep(300);
    await b.ev(`__db.put("review/bx/verdicts/A1", { node: "A1", verdict: "changes", blocking: true, tips: { A1: ${q(tipOf("A1"))} }, author: "u2", at: Date.now() + 60000, batch: "bx", sent: Date.now() + 60000 }); __db.put("review/bx", { status: "submitted", count: 0, verdicts: 1, at: Date.now() + 60000 })`);
    await sleep(300); await submit(); await sleep(400);
    same("comments alone: the retry after a newer verdict is the same batch", [kinds(await shared()), batches(await shared()).size], [["comments", "comments", "marker"], 1]);

    // ---- an Approve whose marker lands late, discarded after the error: the Changes submitted next is above it, also with a Submit of only a comment in between. The other device's clock is
    // ahead, so both Submits take their times from its verdict; this user's old draft is from that clock too, so equal times would let the Approve win.
    for (const between of [false, true]) {
      const t = Date.now() + 60000, tips = { A1: tipOf("A1") }, v = { node: "A1", verdict: "comment", blocking: false, tips };
      await fresh({ seed: { "review/bx": { status: "submitted", count: 0, verdicts: 1, author: "u2", at: t, tips: {} }, "review/bx/verdicts/A1": { ...v, author: "u2", at: t, batch: "bx", sent: t }, [DR + "v-A1"]: { kind: "verdict", ...v, author: "u1", at: t + 9000 } } });
      await ready(); await sleep(200); await press("approve"); await sleep(200); await b.ev(`__db.failAfter(1, "timeout", "^review/[^/]+$", 4000)`); await submit();
      await upto(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the error"); await b.ev(`document.getElementById("vclear").click()`); await sleep(200);
      if (between) { await fx.comment(b, "a", 1, "Only a comment."); await submit(); await upto(`document.querySelector(".cmt.sent")`, "the comment sent"); await sleep(200); }
      await press("changes"); await sleep(200); await submit(); await sleep(400);
      same("Changes is sent, the Approve is not in" + (between ? ", a comment sent in between" : ""), [(await now1())[0], (await b.ev(`Object.keys(__db.docs("review/")).filter(p => p.split("/").length === 2).length`))], [["changes"], between ? 3 : 2]);
      await upto(`Object.keys(__db.docs("review/")).filter(p => p.split("/").length === 2).length === ${between ? 4 : 3}`, "the first marker", 6000); await sleep(200);
      same("the Approve landed late: Changes stays" + (between ? ", a comment sent in between" : ""), (await now1())[0], ["changes"]);
    }

    // ---- leaving while a verdict is still being written asks, also when that is a discard and no draft is left to count
    await fresh(); await ready(); await b.ev(`__db.slow("^data/", 600)`); await press("approve"); await sleep(100);
    same("leaving while the first verdict is being saved asks", [await b.ev(`document.getElementById("count").textContent`), await b.ev(warn)], ["1 verdict, not submitted (saving...)", true]);
    await sleep(3800); await b.ev(`document.getElementById("vclear").click()`); await sleep(100);   // (past the 3 s that the save's acknowledgement keeps the draft shown)
    same("leaving while it is being discarded asks", [await b.ev(`document.getElementById("count").textContent`), await b.ev(warn)], ["No drafts, nothing to submit (saving...)", true]);
    await sleep(800);

    // ---- a Submit whose marker is out or refused: the verdict stays a draft on the panel, never "Submitted by"
    const state = async () => [(await b.ev(panel)).state, ...(await submitting())];
    await fresh(); await ready(); await press("approve"); await sleep(200); await b.ev(`__db.slow("^review/[^/]+$", 500); __db.failWrite(1, "invalid_argument", "^review/[^/]+$")`); await submit(); await sleep(250);
    same("while the marker is out", await state(), ["Draft, not submitted.", true, "1 verdict, submitting..."]);
    for (const [what, act] of [["changed", () => press("changes")], ["discarded", () => b.ev(`document.getElementById("vclear").click()`)]]) {
      await b.ev(`document.getElementById("err").textContent = ""`); await act(); await sleep(50);
      same(`a verdict cannot be ${what} while a Submit runs, and the page says why`, [(await b.ev(panel)).pressed, Object.values(await docs(DR)).map(d => d.verdict), await b.ev(`document.getElementById("err").textContent`)],
        [["approve"], ["approve"], "A submit is running: wait for it to finish before changing a verdict."]);
    }
    await upto(`document.getElementById("err").textContent.startsWith("Submit failed")`, "the refusal"); same("refused", await state(), ["Draft, not submitted.", false, "1 verdict, not submitted"]);
    await submit(); await sleep(900); same("pressed again", [await state(), await b.ev(`document.getElementById("err").textContent`)], [["Submitted by you.", true, "No drafts, nothing to submit"], ""]);
    // no list of markers answers after a lost answer: a failure, until Retry finds the batch, of a verdict alone too
    await fresh(); await ready(); await press("approve"); await sleep(200); await b.ev(`__db.failAfter(1, "timeout", "^review/[^/]+$"); __db.hangRead("^review$")`); await submit();
    await upto(`document.getElementById("err").textContent.startsWith("Submit failed")`, "no way to tell", 13000); await b.ev(`__db.hangRead(null); document.getElementById("retry").click()`); await sleep(300);
    same("Retry finds it, and the error goes", [await state(), await b.ev(`document.getElementById("err").textContent`)], [["Submitted by you.", true, "No drafts, nothing to submit"], ""]);

    // ---- the marker's answer is lost and only the list has it: the draft stays in the db, hidden; a reload shows which it was, and a verdict changed before that is a new draft
    const err = () => b.ev(`document.getElementById("err").textContent`), LOST = "Submitted, but the database's answer was lost. Reload to check.";
    const lose = async () => { await fresh(); await ready(); await press("approve"); await sleep(200); await b.ev(`__db.failAfter(1, "timeout", "^review/[^/]+$")`); await submit(); await sleep(400); };
    for (const landed of [true, false]) {
      await lose(); same("the answer was lost", [await state(), await err(), Object.keys(await docs(DR))], [["Submitted by you.", true, "No drafts, nothing to submit"], LOST, [DR + "v-A1"]]);
      const seed = await docs(""); if (!landed) for (const k of Object.keys(seed)) if (/^review\/[^/]+$/.test(k)) delete seed[k];
      await fresh({ seed }); await ready(); await sleep(300);
      same(landed ? "reloaded, the marker is there: the leftover is not offered" : "reloaded, the marker is not there: the draft is back", await state(), landed ? ["Submitted by you.", true, "No drafts, nothing to submit"] : ["Draft, not submitted.", false, "1 verdict, not submitted"]);
    }
    await lose(); await press("changes"); await sleep(200); same("changed before the reload: a new draft", await state(), ["Draft, not submitted.", false, "1 verdict, not submitted"]);
    await submit(); await sleep(400); same("...and that is what is sent next", [(await state())[0], (await sentRows())[0], await docs(DR)], ["Submitted by you.", ["changes", false], {}]);

    // ---- Approve is saved, the write of Changes gives an error and lands after a Submit sent the Approve: what the reader pressed last shows as a draft as soon as a snapshot has it
    await fresh(); await ready(); await press("approve"); await sleep(200); await b.ev(`__db.failAfter(1, "timeout", ${q(DR)}, 1200)`); await press("changes"); await sleep(200);
    same("Changes is not saved, and the page says so", [await state(), (await err()).startsWith("Could not save the verdict on A1")], [["Draft, not submitted.", false, "1 verdict, not submitted"], true]);
    await submit(); await sleep(400); same("Approve is sent", [await state(), (await sentRows())[0]], [["Submitted by you.", true, "No drafts, nothing to submit"], ["approve", false]]);
    await sleep(1200); same("Changes landed after all: it is a draft", [(await b.ev(panel)).pressed, await state()], [["changes"], ["Draft, not submitted.", false, "1 verdict, not submitted"]]);

    // ---- the drafts list ends with an error: the verdict drafted stays shown, nothing can be set, and the panel says to reload
    // a verdict's own write that fails (js/writes.js, as for a read mark): what was there shows; one that landed after all shows, and its error goes
    const shownNow = async () => [(await b.ev(panel)).pressed, await b.ev(`document.getElementById("err").textContent`)];
    await fresh(); await ready(); await press("approve"); await sleep(200); const [on] = await shownNow(); await b.ev(`__db.slow("^data/", 100); __db.failWrite(1)`); await press("changes"); await sleep(300);
    same("a refused change goes back to the draft that is there, with the error", await shownNow(), [on, "Could not save the verdict on A1: stub: write refused"]);
    await b.ev(`document.getElementById("vclear").click()`); await sleep(300); same("a later write of the same verdict that is saved ends the error", (await shownNow())[1], "");
    await fresh(); await ready(); await b.ev(`__db.slow("^data/", 50); __db.failAfter(1)`); await press("approve"); await sleep(200); same("saved, though its answer was lost: no error", await shownNow(), [on, ""]);
    await b.ev(`__db.failAfter(1, "timeout", ".", 600)`); await press("changes"); await sleep(150); same("it lands only after its error: the old one shows, with the error", [(await shownNow())[0], /answer was lost/.test((await shownNow())[1])], [on, true]);
    await sleep(700); ok("then it is in: it shows, and the error goes", (await shownNow())[1] === "" && JSON.stringify((await shownNow())[0]) !== JSON.stringify(on));
    // no answer in time (20 s, here 300 ms) is no refusal: what was asked keeps showing and Submit waits until every write of the draft has an outcome (window.slowFor: how long later ones take)
    const quick = `(t => { window.setTimeout = (f, ms, ...a) => t(f, ms === 20000 ? 300 : ms === 1200 ? window.slowFor ?? ms : ms, ...a); })(setTimeout)`;
    const giveUp = async (opts, after) => { await fresh(opts); await ready(); await press("approve"); await sleep(opts.snapshotLag ? 1000 : 200); await b.ev(`${quick}; __db.slow("v-A1$", 1200); ${after}`); await press("changes"); await sleep(600); };
    const wait = () => b.ev(`[document.getElementById("submit").disabled, /Submit waits: no answer yet/.test(document.getElementById("count").textContent)]`), UNKNOWN = "No answer yet from the database: it may or may not save the verdict on A1. Submit waits for it; reload the page to check.";
    await giveUp({}, ""); same("no answer: Changes stays, not Approve, and Submit waits", [await shownNow(), await wait()], [[["changes"], UNKNOWN], [true, true]]);
    await submit(); await sleep(900); same("it lands: Changes shows, no error, Submit is on, and nothing was sent", [await shownNow(), await wait(), await sentRows()], [[["changes"], ""], [false, false], []]);
    await submit(); await sleep(400); same("Changes is what is sent", await sentRows(), [["changes", false]]);
    await giveUp({ snapshotLag: 700 }, ""); await upto(`!document.getElementById("submit").disabled`, "Submit on once it is answered"); same("answered before its snapshot: Changes shows", await shownNow(), [["changes"], ""]);
    await giveUp({}, `__db.failWrite(1)`); await sleep(900); same("refused in the end: back to Approve with the error, and Submit is on", [await shownNow(), await wait()], [[["approve"], "Could not save the verdict on A1: stub: write refused"], [false, false]]);
    await giveUp({}, `__db.failAfter(1, "never")`); await sleep(900); same("never answered, but a snapshot has it: that is enough", [await shownNow(), await wait()], [[["changes"], ""], [false, false]]);
    // the reader's last click wins: an older write that lands after it was saved (its answer comes first, or only a snapshot has it) is written over with it, once
    const leaving = () => b.ev(`(e => { window.dispatchEvent(e); return e.defaultPrevented; })(new Event("beforeunload", { cancelable: true }))`), held = async () => Object.values(await docs(DR)).map(d => d.verdict);
    const writes = () => b.ev(`__db.log.filter(w => /v-A1$/.test(w.path)).map(w => w.data?.verdict ?? w.op)`);
    for (const [older, last, how] of [["approve", "changes", ""], ["changes", "approve", ""], ["approve", "changes", `__db.failAfter(2, "never")`]]) {
      const at = `${older} late${how && ", only a snapshot says so"}, ${last} last: `;
      await fresh(); await ready(); await b.ev(`${quick}; __db.slow("v-A1$", 1200); ${how}`); await press(older); await sleep(600); ok(at + "leaving asks", await leaving());
      await b.ev(`window.slowFor = 0`); await press(last); await sleep(200); same(at + "saved, but Submit waits for the older one", [await shownNow(), await wait()], [[[last], ""], [true, true]]);
      await b.ev(`window.slowFor = 400`); await sleep(600); same(at + "the older one landed: the last one shows, and Submit is off until it is written again", [await shownNow(), (await wait())[0], await held()], [[[last], ""], true, [older]]);
      await sleep(500); same(at + "written again, once", [await shownNow(), await wait(), await held(), await writes()], [[[last], ""], [false, false], [last], [last, older, last]]);
      await submit(); await sleep(1500); same(at + "and sent", await sentRows(), [[last, false]]);
    }
    await giveUp({}, ""); await b.ev(`window.slowFor = 0; document.getElementById("vclear").click()`); await sleep(1000); same("the last click is a discard: no draft is left, though the older verdict landed after it", [await shownNow(), (await wait())[1], await held()], [[[], ""], false, []]);
    await giveUp({}, `window.slowFor = 1400`); await b.ev(`window.slowFor = 900`); await press("comment"); await sleep(400); await b.ev(`window.slowFor = 0`); await press("approve"); await sleep(200); same("two are out, a third is saved", [await shownNow(), await wait()], [[["approve"], ""], [true, true]]);
    await sleep(1000); same("both landed after it: it is what stands", [await shownNow(), await wait(), await held()], [[["approve"], ""], [false, false], ["approve"]]);
    await giveUp({}, `window.slowFor = 60000`); await b.ev(`window.slowFor = 0`); await press("approve"); await sleep(3400);   // (3 s: how long an answer is believed over the snapshots, which still hold the older write)
    same("the older one stays out for long: the last click still shows, and Submit waits", [await shownNow(), await wait()], [[["approve"], ""], [true, true]]);
    await giveUp({}, `__db.failWrite(2)`); await b.ev(`window.slowFor = 0`); await press("approve"); await sleep(200); await b.ev(`(([p, d]) => __db.put(p, { ...d, verdict: "comment", at: d.at + 5 }))(Object.entries(__db.docs(${q(DR)}))[0])`); await sleep(3200);
    same("another tab's newer verdict is not ours to write over", [(await shownNow())[0], await held(), await writes()], [["comment"], ["comment"], ["approve", "approve"]]);
    await giveUp({}, ""); await b.ev(`window.slowFor = 0; __db.failWrite(1)`); await press("comment"); await sleep(200); same("a second click is refused: back to the first, still without an answer", [await shownNow(), await wait()], [[["changes"], "Could not save the verdict on A1: stub: write refused"], [true, true]]);
    await giveUp({}, ""); await b.ev(`window.slowFor = 0`); await press("approve"); await sleep(50); await b.ev(`__db.failWrite(1)`); await press("comment"); await sleep(100); same("a third is refused after a second was saved: the second shows, not the first", [(await shownNow())[0], await wait()], [["approve"], [true, true]]);
    await giveUp({}, ""); await press("approve"); await sleep(900); same("two without an answer, the first has landed: the second shows, and Submit waits for it", [(await shownNow())[0], await wait()], [["approve"], [true, true]]);
    await sleep(700); same("both are in: the last click stands", [await shownNow(), await wait()], [[["approve"], ""], [false, false]]);
    await giveUp({ hot: true }, `window.slowFor = 60000`); { const hotData = await b.ev(`JSON.parse(JSON.stringify(__db.snap()))`), seed = await docs(""); await fresh({ hot: true, hotData, seed }); await ready(); await sleep(200); }
    same("republished without an answer: the new page writes the click again", [await shownNow(), await wait(), Object.values(await docs(DR)).map(d => d.verdict)], [[["changes"], ""], [false, false], ["changes"]]);
    await fresh(); await ready(); await press("changes"); await sleep(200); await b.ev(`__db.endRead("lists/drafts$")`); await sleep(100);
    const over = await b.ev(panel); same("the drafts list ended", [over.pressed, over.off, over.blockOff, over.confirm, over.clear, over.state], [["changes"], true, true, false, false, "Your drafts stopped updating: reload the page to set a verdict. The last one known here is a draft, not submitted."]);

    // ---- a write that ended in an error, or that nobody answered, can land after the click that followed it: Submit's own delete of a verdict draft, or an older click. The last one still wins
    const D1 = "drafts/v-A1$", submitted = async how => { await fresh(); await ready(); await press("approve"); await sleep(200); await b.ev(how); await submit(); await sleep(600); };
    for (const [how, fail] of [["an error", `__db.failAfter(1, "timeout", "${D1}", 3000)`], ["no answer", `${quick}; __db.slow("${D1}", 1200)`]]) {
      const at = `Submit's delete, ${how}: `;
      await submitted(fail); same(at + "nothing is said, the verdict shows as submitted, and Submit does not wait", [await shownNow(), (await b.ev(panel)).state, await wait()], [[["approve"], ""], "Submitted by you.", [true, false]]);
      await b.ev(`window.slowFor = 0`); await press("changes"); await sleep(150); same(at + "Changes is saved", [await held(), await wait()], [["changes"], [false, false]]);
      await sleep(3300); same(at + "it landed after Changes: Changes is written again, once, and is still a draft", [await held(), await shownNow(), (await b.ev(panel)).state, await writes()], [["changes"], [["changes"], ""], "Draft, not submitted.", ["approve", "changes", "delete", "changes"]]);
      await submit(); await sleep(600); same(at + "and is what the next Submit sends", [(await sentRows()).map(r => r[0]).sort(), await held()], [["approve", "changes"], []]);
    }
    await submitted(`__db.failWrite(1, "invalid_argument", "${D1}")`); await press("changes"); await sleep(200); await b.ev(`__db.remove("${DR}v-A1")`); await sleep(3300);   // (3 s: how long an answer is believed over a snapshot that lacks the row)
    same("Submit's delete was refused, which is final: another tab's discard of the next verdict is not undone", [await held(), (await b.ev(panel)).state], [[], "Submitted by you."]);
    await fresh(); await ready(); await b.ev(`__db.failAfter(1, "timeout", "${D1}", 1500)`); await press("approve"); await sleep(200); await press("changes"); await sleep(200); same("Approve ended in an error, Changes is saved: Submit is on", [await shownNow(), await wait()], [[["changes"], ""], [false, false]]);
    await sleep(1500); same("Approve landed after it: Changes is written again", [await held(), await shownNow(), await writes()], [["changes"], [["changes"], ""], ["changes", "approve", "changes"]]);
    await fresh(); await ready(); await b.ev(`__db.failAfter(1, "timeout", "${D1}", 1500)`); await press("approve"); await sleep(200); await press("changes"); await sleep(200); await submit(); await sleep(1700);
    same("...and after Changes was submitted: no draft of it is left", [await held(), (await b.ev(panel)).state, (await b.ev(panel)).pressed, await sentRows()], [[], "Submitted by you.", ["changes"], [["changes", false]]]);

    // ---- a republish while writes are out: the new page writes what was asked, so an older verdict cannot stand
    const republished = async opts => { const hotData = await b.ev(`JSON.parse(JSON.stringify(__db.snap()))`), seed = await docs(""); await fresh({ hot: true, hotData, seed, ...opts }); await ready(); };
    const drafts = async () => Object.values(await docs(DR)).map(d => [d.verdict, d.blocking]);
    await fresh({ hot: true }); await ready(); await b.ev(`__db.slow("^data/", 300)`); await press("approve"); await sleep(50); await press("changes"); await sleep(50); await republished(); await sleep(400);
    same("Approve then Changes, republished within the first write: Changes stands, as a draft", [await drafts(), await now1()], [[["changes", false]], [["changes"], "Draft, not submitted", "1 verdict, not submitted"]]);
    await fresh({ hot: true }); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.slow("^data/", 300)`); await press("changes"); await sleep(50); await republished({ snapshotLag: 900 });
    await upto(`!document.getElementById("submit").disabled`, "Submit on after the rewrite"); await submit(); await sleep(2500);
    same("...submitted before the snapshot shows it: the older draft goes too, and Changes is what was sent", [await drafts(), await sentRows(), (await b.ev(panel)).pressed], [[], [["changes", false]], ["changes"]]);
    await fresh({ hot: true }); await ready(); await press("approve"); await sleep(300); await b.ev(`__db.slow("^data/", 300)`); await press("changes"); await sleep(30); await b.ev(`document.getElementById("vclear").click()`); await sleep(50); await republished(); await sleep(400);
    same("Changes then Discard, republished: no draft is left", [await drafts(), (await b.ev(panel)).pressed], [[], []]);
    await fresh({ hot: true, hang: true, hotData: { sel: "A1", verdicts: { A1: { rec: null, over: [] } } } }); await sleep(100);
    same("republished again before the db answers: the click is still kept", await b.ev(`__db.snap().verdicts`), { A1: { rec: null, over: [] } });
    const rec = (tips, verdict = "changes") => ({ rec: { kind: "verdict", node: "A1", verdict, blocking: false, tips, author: "u1", at: 5 }, over: [5] });
    await fresh({ hot: true, hotData: { sel: "A1", verdicts: { A1: rec({ A1: "0".repeat(40) }), B1: rec({}), C1: { rec: { verdict: "<b>x</b>" } }, ZZ: rec({}), A2: 7 } } }); await ready(); await sleep(300);
    same("a kept click made on other tips is written and shown stale; anything else in the saved state is ignored", [await drafts(), (await b.ev(panel)).stale, await b.ev(`document.getElementById("err").textContent`)], [[["changes", false]], true, ""]);

    // ---- Confirm again and Discard draft hide themselves: the focus goes to the verdict buttons, not to the page
    const focused = () => b.ev(`document.activeElement.closest(".vbtns") && document.activeElement.dataset.v`), activate = id => b.ev(`(x => { x.focus(); x.click(); })(document.getElementById(${q(id)}))`);
    await fresh({ seed: { ...old("A1", { A1: "0".repeat(40) }, "changes"), ...mark } }); await ready(); await activate("vconfirm"); await sleep(300);
    same("after Confirm again the focus is on the verdict confirmed", await focused(), "changes");
    await activate("vclear"); await sleep(300);
    same("after Discard draft it is on the verdict shown", await focused(), "changes");

    // ---- a failed write's error stays until the same node succeeds
    await fresh(); await ready(); await b.ev(`__db.slow("^data/", 150); __db.failWrite(1)`); await press("approve"); await select("B1"); await upto(`document.getElementById("node-B1")`, "B1"); await press("changes"); await sleep(700);
    same("A1's write failed, B1's queued one worked: the error stays and names A1", await b.ev(`document.getElementById("err").textContent`), "Could not save the verdict on A1: stub: write refused");

    // ---- no db, a failing user capability, reads that never answer
    await fresh({ noDb: true }); await upto(`document.documentElement.dataset.db === "none"`, "no db");
    same("no db capability: the buttons are off, with the note", [(await b.ev(panel)).off, /database capability/.test((await b.ev(panel)).state), await b.ev(`__db.log.length`)], [true, true, 0]);
    for (const opts of [{ uid: null }, { userId: "null" }]) {
      await fresh(opts); await upto(`document.documentElement.dataset.db === "none"`, "no user id");
      same("no user id: the buttons are off, and the note says why " + q(opts), [(await b.ev(panel)).off, (await b.ev(panel)).state, await b.ev(`__db.log.length`)], [true, "Verdicts need to know who you are, and this page cannot tell, so it cannot save a verdict.", 0]);
    }
    // a reader who may not write sees the submitted verdict, a stale one with its label, and has nothing to press; a click kept over a republish is not written
    await fresh({ canWrite: false, seed: { ...old("A1", { A1: "0".repeat(40) }, "changes"), ...mark }, hot: true, hotData: { sel: "A1", verdicts: { A1: rec({ A1: tipOf("A1") }) } } }); await upto(`document.querySelector(".vbtns [aria-pressed=true]")`, "the submitted verdict"); await sleep(200);
    const view = await b.ev(panel); same("a reader who may not write", [view.pressed, view.off, view.blockOff, view.confirm, view.clear, view.stale, await b.ev(`__db.log.length`)], [["changes"], true, true, false, false, true, 0]);
    ok("and the note says so: " + view.state, /stale: .* You can view verdicts, but not save one\.$/.test(view.state));
    await fresh({ userError: "throw" }); await upto(`document.documentElement.dataset.db === "none"`, "the user capability failing");
    same("a failing user capability: nothing can be set, nothing is written anywhere", [(await b.ev(panel)).off, await b.ev(`__db.log.length`), Object.keys(await docs(""))], [true, 0, []]);
    await fresh({ hangRead: "^review$|drafts$" }); await upto(`document.getElementById("verdict")`, "the panel");
    same("while the reads have not answered, the panel does not say 'no verdict'", /Loading/.test((await b.ev(panel)).state) && (await b.ev(panel)).off, true);
    await upto(`document.getElementById("vstate").textContent.includes("has not answered")`, "the 10 s limit", 12000);
    same("after 10 s: a visible note, the buttons off, never 'No verdict yet'", [/No verdict yet/.test((await b.ev(panel)).state), (await b.ev(panel)).off, await b.ev(`document.getElementById("older").hidden`)], [false, true, false]);
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); }
  if (fails.size) { console.error("verdict.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("verdict.js ok");
})();
