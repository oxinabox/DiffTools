// The colour-scheme toggle (System / Light / Dark), the comment UI and the verdicts on one page, in chromium: node coexist.js PAGE.html
// PAGE is the built example page. The page gets the db stub and a viewer (window.claude.hot), comments in every state (tests/commentfx.js populate: a
// submitted comment, drafts, an outdated one, an open composer with typed text) and verdicts in every state (tests/verdictfx.js: submitted, draft, stale, blocking) and read marks (tests/markfx.js: fresh and stale). Then:
//  - toggling System / Light / Dark (and changing the theme) changes the attribute and the pressed button, and nothing about the comments: same cards, same open composer with its text,
//    same counter and Submit, no db write, and a toggle click never opens a composer;
//  - in every theme the toggle repaints the comment cards (a card that ignores the scheme would look the same in Light and Dark); that they stay readable in both
//    schemes, with the comments on screen, is measured in pixels by themes.js;
//  - at 320, 360, 390, 420, 900 and 1366 px, in every theme, the buttons of a draft card and of the open composer are as wide as their labels and inside their card, and the cards inside the window;
//    the verdict panel (of a stale verdict, with Confirm again; of a draft, with Discard) has its buttons as wide as their labels, inside the panel and the window, no two controls overlapping,
//    and the seals do not make the diagram scroll up and down; the label of every book lies clear of the books and seals and is not cut (markfx.js), and the read marks
//    of the heading and of the files' headers are inside them, over nothing;
//  - at 360 and 1366 px the batch bar and the toggle do not overlap, and the page does not scroll sideways;
//  - the viewer's snapshot has both the scheme and the open composer, and a page started from it shows both again;
//  - Submit still works with Dark chosen.
// Exits 1 and lists every failure.
const { launch } = require("./cdp"), fx = require("./commentfx"), { addVerdicts } = require("./verdictfx"), { addMarks, fitM } = require("./markfx");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: coexist.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, sleep = ms => new Promise(r => setTimeout(r, ms));

// what the comments look like, without the scheme: the cards' text, the composer's text, the counter, Submit's state, the db writes so far
const comments = `(() => ({ cards: [...document.querySelectorAll(".cmt")].map(c => c.textContent.replace(/\\s+/g, " ").trim()), outdated: document.querySelectorAll("#outdated .cmt").length,
  composers: document.querySelectorAll(".composer").length, typed: document.querySelector(".composer textarea")?.value ?? null, count: document.getElementById("count").textContent,
  submit: document.getElementById("submit").disabled, writes: __db.log.length }))()`;
const scheme = `(() => ({ attr: document.documentElement.getAttribute("data-theme"), pressed: [...document.querySelectorAll("#scheme button")].filter(x => x.getAttribute("aria-pressed") === "true").map(x => x.dataset.scheme) }))()`;
// the card's background colour: the first opaque one up the tree
const paint = `(() => { const num = x => x.match(/[\\d.]+/g).map(Number); let e = document.querySelector(".cmt"); for (; e; e = e.parentElement) { const c = num(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0.99) return c.slice(0, 3).join(","); } return "none"; })()`;
const layout = `(() => { const r = id => document.getElementById(id).getBoundingClientRect(), a = r("batch"), c = r("controls"), w = innerWidth;
  const hit = !(a.right <= c.left || c.right <= a.left || a.bottom <= c.top || c.bottom <= a.top);
  const out = [...document.querySelectorAll("#batch > *:not([hidden]), #scheme button, #theme")].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()).filter(x => x.right > w + 0.5 || x.left < -0.5).length;
  return { hit, width: document.documentElement.scrollWidth, out }; })()`;
// the verdict panel of the shown node
const fitV = `(() => { const R = e => e.getBoundingClientRect(), w = innerWidth, bad = [], box = document.querySelector(".verdict");
  if (!box) return { bad: ["no verdict panel"], buttons: 0 };
  const items = [...box.querySelectorAll(".vbtns button, .vacts button")].filter(x => x.getClientRects().length), c = R(box);
  for (const x of items) { const r = R(x), t = document.createRange(); t.selectNodeContents(x); const l = R(t), name = x.textContent.trim();
    if (r.width < l.width - 0.5) bad.push(name + " is " + Math.round(r.width) + "px wide for " + Math.round(l.width) + "px of text");
    if (l.left < r.left - 0.5 || l.right > r.right + 0.5) bad.push(name + " label sticks out of its button");
    if (r.right > c.right + 0.5 || r.left < c.left - 0.5) bad.push(name + " sticks out of the panel"); }
  const lab = box.querySelector(".vblock"), all = [...items, lab].map(R);
  if (R(lab).right > c.right + 0.5) bad.push("Blocking sticks out of the panel");
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], d = all[j]; if (a.left < d.right - 0.5 && d.left < a.right - 0.5 && a.top < d.bottom - 0.5 && d.top < a.bottom - 0.5) bad.push("two verdict controls overlap"); }
  if (c.left < -0.5 || c.right > w + 0.5) bad.push("the verdict panel is outside the window");
  const sc = document.getElementById("diagram").parentElement; if (sc.scrollHeight > sc.clientHeight + 1) bad.push("the seals make the diagram scroll up and down");
  return { bad: [...new Set(bad)], buttons: items.length }; })()`;
const populate = async b => { await fx.populate(b); await fx.addWide(b); await addVerdicts(b); await addMarks(b); };
const click = (b, s) => b.ev(`document.querySelector('#scheme button[data-scheme="${s}"]').click()`);
const pickTheme = (b, t) => b.ev(`(() => { const s = document.getElementById("theme"); s.value = ${q(t)}; s.dispatchEvent(new Event("change")); })()`);

(async () => {
  const b = await launch(), fails = new Set(), fail = (...p) => fails.add(p.join(" "));
  const same = (where, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(where + `: got ${q(got)}, wanted ${q(want)}`); };
  b.on("Page.javascriptDialogOpening", () => b.cmd("Page.handleJavaScriptDialog", { accept: true }));
  try {
    await fx.install(b);
    await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `window.claude.hot = { snapshot(f) { window.__snap = f }, ready(f) { window.__start = f } }` });
    await b.scheme("light"); await b.open(page, 1366);
    // hot.ready only registers the start function: the page starts when the viewer calls it
    await b.ev(`window.__start({})`);
    await populate(b);
    await b.ev(`document.querySelector("section.node details").open = true`); await sleep(100);
    const nodeState = `(() => ({ sel: document.querySelector("section.node")?.id, open: [...document.querySelectorAll("section.node details[open]")].map(d => d.id), pressed: [...document.querySelectorAll("#diagram [aria-pressed=true]")].map(x => x.id) }))()`;
    const keep = await b.ev(nodeState), base = await b.ev(comments);
    if (!keep.open.length) fail("setup: the test could not open a commit");
    if (base.cards.length < 4 || base.composers !== 1 || base.typed !== "Typed, not saved yet." || base.outdated !== 1) fail(`setup: the page has comments in every state, got ${q(base)}`);

    // --- toggling leaves the comments alone ---
    for (const [c, attr, theme] of [["dark", "dark", "signal"], ["light", "light", "ocean"], ["system", null, "chickens"], ["dark", "dark", "boardgames"]]) {
      await click(b, c); await pickTheme(b, theme);
      same(`clicking ${c} and picking ${theme}: the chosen node, its open commits and the pressed book are as before`, await b.ev(nodeState), keep);
      same(`clicking ${c}: the attribute and the pressed button`, await b.ev(scheme), { attr, pressed: [c] });
      same(`clicking ${c}: cards, outdated box, open composer and its text, counter, Submit, db writes are as before`, await b.ev(comments), base);
    }

    // --- the toggle repaints the cards, in every theme ---
    const themes = await b.ev(`JSON.parse(document.getElementById("data").textContent).themes.map(t => t.id)`);
    for (const theme of themes) {
      await pickTheme(b, theme);
      const seen = {};
      for (const sc of ["light", "dark"]) { await click(b, sc); await sleep(400); seen[sc] = await b.ev(paint); }   // 400 ms: past the themes' colour transitions
      if (seen.light === seen.dark) fail(`${theme}: a comment card is painted the same in Light and Dark (${seen.light})`);
    }
    await pickTheme(b, themes[0]); await click(b, "dark");

    // --- cards and composer at phone widths, every theme: buttons as wide as their labels, labels and cards inside the card and the window ---
    const fit = `(() => { const R = e => e.getBoundingClientRect(), w = innerWidth, bad = [];
      const bs = [...document.querySelectorAll(".cmt .acts button, .composer button, button.wide")].filter(x => x.getClientRects().length);
      for (const x of bs) { const r = R(x), c = R(x.closest(".cmt, .composer, .fhead, .commits li, header")), t = document.createRange(); t.selectNodeContents(x); const l = R(t), name = x.className + ":" + x.textContent.trim();
        if (r.width < l.width - 0.5) bad.push(name + " is " + Math.round(r.width) + "px wide for " + Math.round(l.width) + "px of text");
        if (l.width && (l.left < r.left - 0.5 || l.right > r.right + 0.5)) bad.push(name + " label sticks out of its button");
        if (r.right > c.right + 0.5 || r.left < c.left - 0.5) bad.push(name + " sticks out of its card by " + Math.round(r.right - c.right) + "px"); }
      for (const c of document.querySelectorAll(".cmt, .composer")) if (c.getClientRects().length && (R(c).left < -0.5 || R(c).right > w + 0.5)) bad.push("a card or composer is outside the window");
      return { bad: [...new Set(bad)], buttons: bs.length, width: document.documentElement.scrollWidth }; })()`;
    await b.open(page, 1366); await b.ev(`window.__start({})`); await populate(b);
    for (const theme of themes) {
      await pickTheme(b, theme);
      for (const w of [320, 360, 390, 420, 900, 1366]) {
        await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(150);
        await b.ev(`document.getElementById("book-A1").click()`); await sleep(60);   // the comments are on A1
        const r = await b.ev(fit), m = await b.ev(fitM);
        if (m.labels < 4 || m.boxes < 4) fail(`${theme} at ${w}px: the test found only ${m.labels} progress labels and ${m.boxes} Viewed boxes`);
        if (m.bad.length) fail(`${theme} at ${w}px: ${m.bad.join("; ")}`);
        if (r.buttons < 4) fail(`${theme} at ${w}px: the test found only ${r.buttons} card buttons`);
        if (r.bad.length) fail(`${theme} at ${w}px: ${r.bad.join("; ")}`);
        if (r.width > w + 2) fail(`${theme} at ${w}px: the page scrolls sideways (${r.width}px wide)`);   // the bare page is 2px over at 360
        for (const node of ["C1", "A2"]) {   // C1: stale, with Confirm again; A2: a draft, with Discard
          await b.ev(`document.getElementById("book-${node}").click()`); await sleep(60);
          const v = await b.ev(fitV);
          if (v.buttons < 4) fail(`${theme} at ${w}px, ${node}: the test found only ${v.buttons} verdict buttons`);
          if (v.bad.length) fail(`${theme} at ${w}px, ${node}: ${v.bad.join("; ")}`);
        }
      }
    }
    await b.cmd("Emulation.clearDeviceMetricsOverride");

    // --- the batch bar and the toggle, side by side ---
    for (const w of [360, 1366]) {
      await b.open(page, w); await b.ev(`window.__start({})`); await fx.until(b, `document.documentElement.dataset.db === "ok"`, "the db handle");
      const bare = await b.ev(layout); await populate(b); const full = await b.ev(layout);
      same(`at ${w}px the batch bar and the toggle do not overlap or stick out`, [full.hit, full.out, bare.hit, bare.out], [false, 0, false, 0]);
      if (full.width > w + 2) fail(`at ${w}px the page scrolls sideways: it is ${full.width}px wide`);   // the bare page is 2px over at 360 (the diagram's scroller), not a comment's doing
      if (full.width > bare.width) fail(`at ${w}px the comments widen the page from ${bare.width}px to ${full.width}px`);
    }

    // --- the viewer's snapshot and a restart from it ---
    await b.open(page, 1366); await b.ev(`window.__start({})`); await populate(b); await click(b, "dark");
    const snap = await b.ev(`JSON.parse(JSON.stringify(window.__snap()))`);
    same("the snapshot has the chosen scheme", snap.scheme, "dark");
    same("the snapshot has the open composer with its text", snap.compose?.body, "Typed, not saved yet.");
    await b.open(page, 1366); await b.ev(`window.__start(${q(snap)})`);
    await fx.until(b, `document.querySelector(".composer textarea")`, "the composer back after a restart");
    same("a page started from the snapshot shows Dark and the composer with its text", await b.ev(`[${scheme}, document.querySelector(".composer textarea").value]`), [{ attr: "dark", pressed: ["dark"] }, "Typed, not saved yet."]);

    // --- Submit with Dark chosen ---
    await b.open(page, 1366); await b.ev(`window.__start({})`); await populate(b); await click(b, "dark");
    const before = await b.ev(`document.querySelectorAll(".cmt.sent").length`);
    await b.ev(`document.getElementById("submit").click()`);
    await fx.until(b, `document.querySelectorAll(".cmt.sent").length > ${before}`, "the batch sent");
    const writes = await b.ev(`__db.log.filter(w => w.op === "set" && w.path.startsWith("review/")).map(w => w.path)`);
    same("after Submit with Dark chosen: still Dark, and the batch marker is the last shared write", [await b.ev(scheme), /^review\/[^/]+$/.test(writes.at(-1)), writes.length > 1], [{ attr: "dark", pressed: ["dark"] }, true, true]);
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); }
  if (fails.size) { console.error("coexist.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("coexist.js ok");
})();
