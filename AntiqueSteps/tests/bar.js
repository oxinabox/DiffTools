// The bar with the count, the messages, Retry and Submit review, in chromium against the db stub: node bar.js PAGE.html. PAGE is the built example page.
//  - one Submit on the page, in the bar; the bar is at the bottom of the window wherever the page is scrolled, at 320, 390 and 1366 px, one line high at 1366;
//  - at the end of the page the last lines are above it; a focused button and a composer that opens (or that the bar grows over) are never under it;
//  - it counts comments and verdicts apart; with nothing to submit it is smaller, and Submit is off; every message is in it;
//  - its status region is not written on every key typed; it keeps clear of a phone's safe area;
//  - each message is on its own line; in a very small window only they scroll, and the buttons and an open composer stay in reach;
//  - the page does not jump when the bar grows over a composer that was already partly behind it.
// What it says in each state of the db is in comments.js and verdict.js, its colours in themes.js. Exits 1 and lists every failure.
const { launch } = require("./cdp"), fx = require("./commentfx");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: bar.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, FRAMES = `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))`;   // two frames: what a change of size sets off (the ResizeObserver) has run, however slow the machine
const count = `document.getElementById("count").textContent`, type = t => `(e => { e.value = ${q(t)}; e.dispatchEvent(new Event("input", { bubbles: true })); })(document.querySelector(".composer textarea"))`;
// is the bar whole, in the window, and at its bottom?
const inSight = `(r => r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && innerHeight - r.bottom <= 12)(document.getElementById("batch").getBoundingClientRect())`;
const height = `document.getElementById("batch").offsetHeight`;
// by how many px does the bar cover the bottom of `sel`? (0 or less: not at all)
const covered = sel => `document.querySelector(${q(sel)}).getBoundingClientRect().bottom - document.getElementById("batch").getBoundingClientRect().top`;
// scroll so that the n-th added line of A1 is the last thing in the window, behind the bar
const atEdge = n => `(r => scrollBy(0, r.getBoundingClientRect().bottom - innerHeight))(${fx.row("a", n)})`;

(async () => {
  const b = await launch(), fails = new Set(), fail = (...p) => fails.add(p.join(" "));
  const same = (where, got, want) => { if (q(got) !== q(want)) fail(`${where}: got ${q(got)}, wanted ${q(want)}`); };
  const clear = async (where, sel) => { const px = await b.ev(covered(sel)); if (!(px <= 0)) fail(`${where}: the bar covers ${Math.round(px)}px of ${sel}`); };
  const seen = async where => { for (const y of [0, 700, 1e6]) { await b.ev(`scrollTo(0, ${y})`); await b.ev(FRAMES); same(`${where}, scrolled to ${y}: the bar is at the bottom of the window`, await b.ev(inSight), true); } await clear(`${where}, at the end of the page`, "footer .wrap"); };
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  try {
    await require("./clock").install(b); await fx.install(b);
    for (const w of [320, 390, 1366]) {
      const at = `at ${w}px`;
      await b.open(page, w, 800); await fx.until(b, `document.documentElement.dataset.db === "ok" && !/Loading/.test(${count})`, "the drafts");
      same(`${at}: one Submit, in the bar, and none in the header`, await b.ev(`[[...document.querySelectorAll("button")].filter(x => /^Submit/.test(x.textContent)).length, !!document.querySelector("#batch #submit"), !!document.querySelector("header #submit")]`), [1, true, false]);
      same(`${at}: every part of it is in the bar, with one status region`, await b.ev(`[["count", "err", "note", "older", "retry"].filter(i => !document.querySelector("#batch #" + i)), document.querySelectorAll("#batch [role=status]").length, !!document.querySelector("#batch [role=alert]#err")]`), [[], 1, true]);
      const quiet = await b.ev(height); same(`${at}: nothing to submit`, await b.ev(`[${count}, document.getElementById("submit").disabled]`), ["No drafts, nothing to submit", true]);
      await seen(`${at}, nothing to submit`);

      // a focused button is scrolled clear of the bar, not only into the window
      await b.ev(atEdge(3)); await b.ev(`${fx.row("a", 3)}.querySelector("button.add").focus()`); await b.ev(FRAMES); await clear(`${at}, a focused +`, ":focus");

      // the composer of a line just above the bar opens in sight, buttons and all
      // (from several heights: the browser scrolls only a box that it cannot see, and one whose buttons alone are under the bar it can)
      for (const up of [70, 130, 190, 220, 250, 280]) { await b.ev(`document.querySelector(".composer .cancel")?.click(); document.activeElement.blur()`); await b.ev(atEdge(3));
        await b.ev(`scrollBy(0, ${up}); ${fx.row("a", 3)}.querySelector("button.add").click()`); await fx.until(b, `document.querySelector(".composer textarea")`, "a composer"); await b.ev(FRAMES); await clear(`${at}, a composer that opens ${up}px up`, ".composer"); }
      await b.ev(`scrollBy(0, ${covered(".composer")})`);   // its foot on the bar's top edge
      // typing: the text of the bar changes once, not per key, and where it grows the composer is still clear of it
      await b.ev(`window.__told = 0; new MutationObserver(() => __told++).observe(document.querySelector("#batch [role=status]"), { childList: true, characterData: true, subtree: true })`);
      for (const t of ["T", "Ty", "Typ", "Type", "Typed"]) await b.ev(type(t)); await b.ev(FRAMES);
      same(`${at}: five keys typed`, await b.ev(`[__told, ${count}]`), [1, "No drafts, nothing to submit (a comment is typed but not saved)"]); await clear(`${at}, a composer with text typed`, ".composer");
      await b.ev(`document.querySelector(".composer .save").click()`); await fx.until(b, `!document.querySelector(".composer")`, "the draft saved");
      same(`${at}: one comment`, await b.ev(`[${count}, document.getElementById("submit").disabled]`), ["1 comment, not submitted", false]);

      await fx.comment(b, "a", 0, "Another."); await b.ev(`document.querySelector('.vbtns button[data-v="approve"]').click()`); await fx.until(b, `/verdict/.test(${count}) && !/saving/.test(${count})`, "the verdict saved");
      same(`${at}: comments and verdicts are counted apart`, await b.ev(count), "2 comments, 1 verdict, not submitted");
      const loud = await b.ev(height); if (!(loud > quiet)) fail(`${at}: with something to submit the bar is ${loud}px high, not more than the ${quiet}px it has with nothing`);
      if (w === 1366 && loud > 60) fail(`${at}: the bar is ${loud}px high, more than one line`);
      await seen(`${at}, three drafts`);

      // the longest messages, all at once: still whole, in the window, over no last line
      // (the page's timers may repaint the bar at any moment: then the messages are put back, before a frame is drawn)
      const say = (err, older, note) => b.ev(`((e, o, n) => { const $ = i => document.getElementById(i), put = () => { for (const [i, t] of [["err", e], ["oldertext", o], ["note", n]]) if ($(i).textContent !== t) $(i).textContent = t; $("older").hidden = $("retry").hidden = false; };
        put(); (window.__put = new MutationObserver(put)).observe($("batch"), { subtree: true, childList: true, characterData: true, attributes: true }); })(${q(err)}, ${q(older)}, ${q(note)})`);
      await say("Submit failed, nothing was submitted. Your drafts are kept: press Submit to try again. (the database said something long)", "Some submitted comments or verdicts could not be loaded (3 reads got no answer).", "2 rows in the database had an unexpected shape and are not shown."); await b.ev(FRAMES);
      same(`${at}: Retry shows with its message`, await b.ev(`document.getElementById("retry").checkVisibility()`), true); await seen(`${at}, every message`);
      same(`${at}: each message is on its own line`, await b.ev(`(rs => rs.every((r, i) => r.height > 0 && (!i || r.top >= rs[i - 1].bottom)))(["err", "count", "note", "older"].map(i => document.getElementById(i).getBoundingClientRect()))`), true);
      same(`${at}: the page does not scroll sideways`, await b.ev(`document.documentElement.scrollWidth <= innerWidth + 2`), true);   // the bare page is 2px over at 360 (coexist.js)
      await b.ev(`__put.disconnect(); document.getElementById("err").textContent = document.getElementById("note").textContent = ""; document.getElementById("older").hidden = document.getElementById("retry").hidden = true`);

      await b.ev(`document.getElementById("submit").click()`); await fx.until(b, `document.querySelectorAll(".cmt.sent").length === 2`, "the batch sent"); await fx.until(b, `${height} === ${quiet}`, `the bar small again ${at}`);
    }
    // a composer that the reader has scrolled partly behind the bar: the page does not jump when the bar grows, for the second time too
    await b.open(page, 1366, 800); await fx.until(b, `document.documentElement.dataset.db === "ok" && !/Loading/.test(${count})`, "the drafts");
    await fx.comment(b, "a", 3, "Typed.", false); await b.ev(`document.getElementById("err").textContent = ${q("something went wrong ".repeat(12))}`); await b.ev(FRAMES); await b.ev(`scrollBy(0, ${covered(".composer")} - 20)`); await b.ev(FRAMES);
    const before = await b.ev(`[scrollY, ${height}]`); same("the composer is 20px behind the bar", Math.round(await b.ev(covered(".composer"))), 20);
    await b.ev(`document.getElementById("err").textContent = ${q("something long went wrong ".repeat(24))}`); await b.ev(FRAMES);
    const after = await b.ev(`[scrollY, ${height}]`); if (!(after[1] > before[1])) fail("the bar did not grow, so the jump could not be checked"); same("the bar grows: the page stays where the reader left it", after[0], before[0]);

    // the window of a 1280x1024 screen at 400 % zoom, Submit refused: the messages scroll, the buttons are in sight, and a composer has room above the bar
    await b.open(page, 320, 256); await fx.until(b, `document.documentElement.dataset.db === "ok" && !/Loading/.test(${count})`, "the drafts");
    await fx.comment(b, "a", 0, "One."); await b.ev(`__db.failWrite(1, "invalid_argument", "^review/"); document.getElementById("submit").click()`); await fx.until(b, `document.getElementById("err").textContent.startsWith("Submit failed")`, "the refusal");
    const pressable = id => b.ev(`(r => document.elementFromPoint(r.left + r.width / 2, r.bottom - 2)?.id === ${q(id)})(document.getElementById(${q(id)}).getBoundingClientRect())`);
    await b.ev(FRAMES); same("320x256, refused: Submit can be pressed", await pressable("submit"), true);
    same("and the first line of the error is in sight, nothing scrolled", await b.ev(`(e => { const m = document.getElementById("says"), r = m.getBoundingClientRect(), line = document.createRange(); line.setStart(e.firstChild, 0); line.setEnd(e.firstChild, "Submit failed".length); return [m.scrollTop, [...line.getClientRects()].every(l => l.top >= r.top - 1 && l.bottom <= r.bottom + 1)]; })(document.getElementById("err"))`), [0, true]);
    await fx.comment(b, "a", 3, "Typed.", false); await b.ev(FRAMES); await clear("320x256, refused, a composer that opens", ".composer"); same("and its Save is in the window", await b.ev(`document.querySelector(".composer .save").getBoundingClientRect().top >= 0`), true);
    await b.ev(`document.getElementById("older").hidden = document.getElementById("retry").hidden = false; document.getElementById("oldertext").textContent = "Some submitted comments or verdicts could not be loaded (3 reads got no answer)."`); await b.ev(FRAMES);
    same("320x256, every message: Retry and Submit can be pressed", [await pressable("retry"), await pressable("submit")], [true, true]);
    same("and the messages can be scrolled to their end", await b.ev(`(m => { m.scrollTop = 1e6; const e = document.getElementById("older").getBoundingClientRect(), r = m.getBoundingClientRect(); return e.bottom <= r.bottom + 1; })(document.getElementById("older").closest("#batch > *"))`), true);

    // a phone with a bar of its own at the bottom
    await b.cmd("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } }); await b.ev(FRAMES);
    const gap = await b.ev(`innerHeight - document.getElementById("batch").getBoundingClientRect().bottom`); if (gap < 34) fail(`with a safe area of 34px the bar is ${gap}px from the bottom of the window`);
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); }
  if (fails.size) { console.error("bar.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("bar.js ok");
})();
