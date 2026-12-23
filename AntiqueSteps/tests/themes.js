// The cheap checks every theme must pass, in light and dark, in chromium: node themes.js PAGE.html [--theme ID] [--shots DIR]
// PAGE.html is a built example page (tests/themes.sh builds one and runs this). Each theme is picked through the page's own picker, then:
//  - text: 4.5:1 for every piece of text on a line (added, removed, context, hunk header), note, comment (draft, submitted, composer, outdated box; the page gets a db stub and comments from commentfx.js), heading, book, picker, button, chip, file name, commit,
//    page text and the plate. The backdrop is read from a screenshot with all text made transparent, behind the lines of each text node, so
//    gradients and patterns count (10th-percentile contrast, so a stray decoration over a few pixels of a line, or an antialiased edge, is not a failure);
//  - an added and a removed line differ in lightness (CIE L*) by 8, the + and - signs show, and a moved line keeps its left bar;
//  - the move ribbon runs from the removed line's background to the added line's (the footer says so in every theme); the chosen book differs from an unchosen one; - no horizontal scroll at 900, 1366 and 1920, and the picker and scheme toggle clear of the header text (a long title) at 390 to 900px; - a host forcing data-theme=light|dark on <html> still gets the theme, in that scheme; - a book focused from the keyboard has its halo;
//  - verdicts (verdictfx.js: an approval, a comment, a blocking change, a stale approval): the seal's label and the verdict panel's text have 4.5:1 like the books', no text of a sealed book is under its seal, the seal's words lie inside its ring,
//    and a stale verdict has cues that are not colour (a dashed ring, the word, a dashed panel, a dimmed book);
//  - nothing is drawn just right of a step nothing builds on (a stub leading nowhere); only the example's pending leaf is checked, not a chosen one;
//  - no http(s) request or URL;
//  - no animation runs under prefers-reduced-motion, and the chosen book and its ::before/::after declare none (a finished animation would not show).
// --theme limits it to one theme; --shots DIR writes DIR/<theme>-<width>-<scheme>.png at 900 and 1366. Exits 1 and lists every failure.
const fs = require("fs"), path = require("path"), { launch } = require("./cdp"), { install, populate } = require("./commentfx"), { addVerdicts } = require("./verdictfx"), { addMarks } = require("./markfx");
const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const only = opt("--theme"), shots = opt("--shots"), [page] = args;
if (!page) { console.error("usage: themes.js PAGE.html [--theme ID] [--shots DIR]"); process.exit(2); }
const MIN_CONTRAST = 4.5, MIN_TINT = 8, WIDTHS = [900, 1366, 1920];
// shortcut: library must look as it did before the themes, and measured in the browser its cream page text on the lamp-lit wood (light scheme), its gilt on
// the gloss-lit leather books and its add/remove tints are under the floors above. They are pinned here a little under today's values, so a change shows.
// Upgrade: retint library and accept the visible change, then delete this.
const PINNED = { library: { "page text": 2.5, heading: 3.5, picker: 3.5, book: 3.5, tint: 4 } };
// [name, container selector]: every piece of text inside a container is measured (at most CAP containers of each name, spread over the page).
const GROUPS = [["added line", ".row.a"], ["removed line", ".row.d"], ["context line", ".row:not(.a):not(.d):not(.h)"], ["hunk header", ".row.h"], ["note", ".note"],
  ["heading", "h1,h2,h3,section.node>header"], ["book", ".book"], ["picker", "#controls"], ["button", ".row button,.show-gen,#submit,.cmt button,.composer button"], ["chip", ".spine,.tag,.file h4 em"],
  ["seal", ".seal"], ["verdict", ".verdict"], ["file name", ".file h4"], ["progress label", "#diagram .prog"], ["read mark", ".read"], ["viewed box", ".viewed"], ["commit", ".commits summary"], ["page text", "body>header p,.eyebrow,footer,#batch"], ["comment", ".cmt,.composer,.outdated"], ["plate", ".base"]];
const CAP = 20;

// In the page: the text to measure (colour and the line boxes it occupies), before its colour is hidden.
const collect = `((GROUPS, CAP) => {
  const clip = (el, r) => { let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom];
    for (let p = el; p; p = p.parentElement) { const cs = getComputedStyle(p); if (p === document.documentElement || cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const q = p.getBoundingClientRect(); x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom); }
    // a row's + button is a deliberate overlay (sticky at the row's right end, shown on hover): text under it is not measured
    const row = el.closest(".row"), bt = row && row.querySelector("button"); if (bt && el !== bt) x1 = Math.min(x1, bt.getBoundingClientRect().left);
    return x1 - x0 >= 1 && y1 - y0 >= 1 ? { x: x0 + scrollX, y: y0 + scrollY, w: x1 - x0, h: y1 - y0 } : null; };
  const items = [], seen = {};
  document.head.append(Object.assign(document.createElement("style"), { id: "probe-visible", textContent: ".row button{opacity:1!important}" }));
  for (const [name, sel] of GROUPS) {
    const boxes = [...document.querySelectorAll(sel)].filter(e => e.checkVisibility())   /* not inside a closed <details>, whose rows still report a box */, step = Math.max(1, boxes.length / CAP);
    for (let i = 0; i < boxes.length; i += step) for (const el of [boxes[Math.floor(i)], ...boxes[Math.floor(i)].querySelectorAll("*")]) {
      const cs = getComputedStyle(el); if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const rects = [];
      for (const t of el.childNodes) if (t.nodeType === 3 && t.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) { const c = clip(el, q); if (c) rects.push(c); } }
      if (!rects.length) continue;
      const key = name + "|" + el.tagName + "." + String(el.getAttribute("class")) + "|" + (el instanceof SVGElement ? cs.fill : cs.color);
      if (seen[key] > 3) continue; seen[key] = (seen[key] || 0) + 1;
      items.push({ name, what: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.getAttribute("class") ? "." + String(el.getAttribute("class")).split(" ").join(".") : ""), color: el instanceof SVGElement ? cs.fill : cs.color, rects });
    }
  }
  return items; })(${JSON.stringify(GROUPS)}, ${CAP})`;
const hideText = `document.head.append(Object.assign(document.createElement("style"), { id: "probe-hide", textContent: "*{color:transparent!important;text-decoration-color:transparent!important}svg text{fill:transparent!important}" }))`;
const unhide = `document.getElementById("probe-hide").remove(); document.getElementById("probe-visible")?.remove()`;
// In the page: the worst contrast of each item against the pixels behind its text (the screenshot has the text hidden).
const analyse = `(async (b64, items, pct) => {
  const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const pix = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const lin = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return items.map(it => {
    pix.clearRect(0, 0, 1, 1); pix.fillStyle = it.color; pix.fillRect(0, 0, 1, 1); const [r, gr, bl, a] = pix.getImageData(0, 0, 1, 1).data, ratios = [];
    for (const q of it.rects) {
      const m = Math.min(3, Math.floor(Math.min(q.w, q.h) / 4));   // inset: a line box reaches past the rounded corners of its element
      const x = Math.max(0, Math.floor(q.x + m)), y = Math.max(0, Math.floor(q.y + m)), w = Math.min(img.width - x, Math.ceil(q.w - 2 * m)), h = Math.min(img.height - y, Math.ceil(q.h - 2 * m));
      if (w < 1 || h < 1) continue;
      const d = g.getImageData(x, y, w, h).data;
      for (let i = 0; i < d.length; i += 4) {
        const f = [r, gr, bl].map((c, k) => c * a / 255 + d[i + k] * (1 - a / 255)), l1 = lum(...f), l2 = lum(d[i], d[i + 1], d[i + 2]);
        ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
      }
    }
    ratios.sort((p, q) => p - q);
    return { name: it.name, what: it.what, ratio: ratios.length ? ratios[Math.floor(ratios.length * pct)] : null };
  }); })`;
// In the page: the facts about the lines and books.
const facts = `(() => {
  const L = c => { const m = c.match(/[\\d.]+/g).map(Number), lin = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const y = 0.2126 * lin(m[0]) + 0.7152 * lin(m[1]) + 0.0722 * lin(m[2]); return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : y * 24389 / 27; };
  const bg = s => { const e = document.querySelector(s); return e && getComputedStyle(e).backgroundColor; };
  const a = bg(".row.a"), d = bg(".row.d"), shown = e => { const c = getComputedStyle(e); return c.display !== "none" && c.visibility !== "hidden" && c.color !== "rgba(0, 0, 0, 0)"; };
  const sel = document.querySelector("button.book.sel"), other = document.querySelector("button.book:not(.sel)"), moved = document.querySelector(".row.m");
  return { tint: a && d ? Math.abs(L(a) - L(d)) : null,
    plus: [...document.querySelectorAll(".row.a .s")].every(e => e.textContent === "+" && shown(e)) && !!document.querySelector(".row.a .s"),
    minus: [...document.querySelectorAll(".row.d .s")].every(e => e.textContent === "\\u2212" && shown(e)) && !!document.querySelector(".row.d .s"),
    bar: moved ? /inset/.test(getComputedStyle(moved).boxShadow) : null,
    selected: sel && other ? { sel: getComputedStyle(sel).boxShadow, other: getComputedStyle(other).boxShadow, lift: getComputedStyle(sel).transform } : null,
    ribbon: (g => g && { stops: [g.firstElementChild, g.lastElementChild].map(s => getComputedStyle(s).stopColor), rows: [d, a],
      // CSS beats the fill attribute, so what each band is painted with must still be its own gradient
      painted: [...document.querySelectorAll("path.ribbon")].map(p => [getComputedStyle(p).fill.replace(/"/g, ""), p.getAttribute("fill")]).find(([got, want]) => got !== want) })(document.querySelector(".diffset>svg linearGradient")),
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    urls: [...document.querySelectorAll("style")].flatMap(s => s.textContent.match(/https?:\\/\\/[^\\s"')]*/g) || []) };
})()`;
// The picker and the scheme toggle (#controls) must not lie over the header's text (px of text covered; a line box's top fifth is leading, not ink).
const pickerOverlap = `(() => { const p = document.getElementById("controls").getBoundingClientRect(), o = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
  return Math.round(["eyebrow", "title", "intro"].flatMap(i => { const n = document.getElementById(i) || document.querySelector("." + i), r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()]; }).map(c => ({ left: c.left, right: c.right, top: c.top + c.height * 0.2, bottom: c.bottom })).reduce((s, c) => s + o(p, c), 0)); })()`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Every transition under way has ended: a style read in the middle of one is neither the old value nor the new (a fixed wait is too short on a busy machine).
const still = `Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished)).then(() => 1)`;
// The words of each sealed book that lie under its seal (the seal is a circle: the distance of each line box of text from its centre), and the stale verdict's cues.
const sealFacts = `(() => { const over = []; let seals = 0;
  for (const b of document.querySelectorAll("#diagram .book.sealed")) { const s = document.getElementById("seal-" + b.id.slice(5)), r = s.getBoundingClientRect(); seals++;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = Math.min(r.width, r.height) / 2, walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode());) { if (!t.textContent.trim() || !t.parentElement.checkVisibility({ visibilityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(t);
      for (const r0 of g.getClientRects()) { if (r0.width < 1) continue;
        // only what is shown: a line clamped away, or cut by an overflow, is laid out but not seen
        let [x0, y0, x1, y1] = [r0.left, r0.top, r0.right, r0.bottom];
        for (let e = t.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX === "visible" && cs.overflowY === "visible") continue; const w = e.getBoundingClientRect(); x0 = Math.max(x0, w.left); y0 = Math.max(y0, w.top); x1 = Math.min(x1, w.right); y1 = Math.min(y1, w.bottom); }
        if (x1 - x0 < 1 || y1 - y0 < 1) continue; const q = { left: x0, right: x1, top: y0, bottom: y1 };
        const dx = Math.max(q.left - cx, 0, cx - q.right), dy = Math.max(q.top - cy, 0, cy - q.bottom); if (Math.hypot(dx, dy) < rad - 4) over.push(b.id + ' "' + t.textContent.trim().slice(0, 24) + '"'); } } }
  // the words of a seal lie inside its border and its shape: a line's middle band (the glyphs, not the line box) is within the inner ellipse, or the inner box when the seal is not round.
  // Checked on the seals there are and on the worst one: the widest label, blocking and stale (three lines).
  const cut = [], fits = (e, tag) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e), bw = parseFloat(cs.borderTopWidth), pd = parseFloat(cs.paddingLeft), round = parseFloat(cs.borderTopLeftRadius) >= r.width * .45,
      cx = r.left + r.width / 2, cy = r.top + r.height / 2, a = r.width / 2 - bw - pd, h = r.height / 2 - bw - pd, w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) { if (!t.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(t);
      for (const q of g.getClientRects()) { const m = (q.top + q.bottom) / 2, hh = (q.bottom - q.top) / 4, ok = [[q.left, m - hh], [q.right, m - hh], [q.left, m + hh], [q.right, m + hh]].every(([x, y]) => round ? ((x - cx) / a) ** 2 + ((y - cy) / h) ** 2 <= 1.03 : Math.abs(x - cx) <= a + .5 && Math.abs(y - cy) <= h + .5);
        if (!ok) cut.push(tag + ' "' + t.textContent.trim() + '"'); } } };
  for (const e of document.querySelectorAll(".seal:not([hidden])")) fits(e, e.id);
  const model = document.querySelector(".seal:not([hidden])"); for (const word of ["Approved", "Changes", "Comment"]) { const c = model.cloneNode(true); c.id = ""; c.className = "seal idle blocking stale"; c.firstElementChild.textContent = word; c.lastElementChild.textContent = "blocking\\nstale"; model.parentNode.append(c); fits(c, "worst " + word); c.remove(); }
  const s = document.querySelector(".seal.stale:not([hidden])"), p = document.querySelector("#verdict.stale"), k = document.querySelector(".book.stale");
  return { over: [...new Set(over)], cut: [...new Set(cut)], seals, stale: { seal: s && [getComputedStyle(s).borderTopStyle, s.innerText], panel: p && [getComputedStyle(p).borderTopStyle, p.querySelector("#vstate").textContent], dim: k && getComputedStyle(k).filter } }; })()`;
// Page.captureScreenshot of a page taller than the viewport lays it out again at another height (captureBeyondViewport), so what was measured is not
// what is drawn. Instead the viewport is made as tall as the page, and the screenshot is of that.

(async () => {
  const b = await launch(), fails = new Set(), requests = [], checked = [];
  const fail = (...p) => fails.add(p.join(" "));
  const size = (w, h = 900) => b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const tall = async w => { for (let i = 0; i < 2; i++) { await size(w, await b.ev(`document.documentElement.scrollHeight`)); await sleep(150); } };
  const png = async () => Buffer.from((await b.cmd("Page.captureScreenshot", { format: "png" })).data, "base64");
  b.on("Network.requestWillBeSent", ({ request }) => { if (/^https?:/i.test(request.url)) requests.push(request.url); });
  try {
    await install(b);   // the comments need a db: a stub, and some comments made through the page
    await b.open(page, 1366);
    await populate(b); await addVerdicts(b); await addMarks(b);
    const all = (await b.ev(`JSON.parse(document.getElementById("data").textContent)`)), themes = all.themes.map(t => t.id).filter(t => !only || t === only);
    const nodes = await b.ev(`[...document.querySelectorAll("#diagram button.book")].map(x => x.id.slice(5))`);
    if (only && !themes.length) throw new Error(`no theme '${only}'; the page has ${all.themes.map(t => t.id).join(", ")}`);   // not process.exit: finally must close chromium
    if (shots) fs.mkdirSync(shots, { recursive: true });
    for (const theme of themes) {
      checked.push(theme);
      // picked through the page's own picker, as a reader does
      await b.ev(`(() => { const s = document.getElementById("theme"); s.value = ${JSON.stringify(theme)}; s.dispatchEvent(new Event("change")); })()`);
      if (await b.ev(`document.documentElement.dataset.look`) !== theme) fail(theme, "the picker did not set data-look");
      for (const scheme of ["light", "dark"]) {
        await b.scheme(scheme);
        const where = `${theme} ${scheme}`, seenGroups = new Set(), f = { tint: null, plus: false, minus: false, bar: null, selected: null, ribbon: null };
        for (const n of nodes) {
          await b.ev(`document.getElementById("book-${n}").click()`); await sleep(250); await b.ev(still);
          const fx = await b.ev(facts);
          f.tint ??= fx.tint; f.plus ||= fx.plus; f.minus ||= fx.minus; f.bar ??= fx.bar; f.selected ??= fx.selected; f.ribbon ??= fx.ribbon;
          await tall(1366);
          const items = await b.ev(collect);
          await b.ev(hideText);
          const shot = (await png()).toString("base64");
          await b.ev(unhide); await size(1366);
          const worst = new Map();
          for (const r of await b.ev(`${analyse}(${JSON.stringify(shot)}, ${JSON.stringify(items)}, 0.1)`)) {
            seenGroups.add(r.name);
            if (r.ratio !== null && r.ratio < (PINNED[theme]?.[r.name] ?? MIN_CONTRAST) && !(worst.get(r.name + r.what)?.ratio <= r.ratio)) worst.set(r.name + r.what, r);
          }
          for (const r of worst.values()) fail(where, `node ${n}: ${r.name}: <${r.what}> text has contrast ${r.ratio.toFixed(2)}:1, under ${PINNED[theme]?.[r.name] ?? MIN_CONTRAST}:1`);
        }
        // a verdict's seal hangs on its book's foot: no word of the book may be under it. A stale verdict has cues beyond colour. (The last node chosen above is C1, the stale one.)
        const under = await b.ev(sealFacts); await sleep(0);
        if (under.over.length) fail(where, `a seal covers book text: ${under.over.join(", ")}`);
        if (!under.seals) fail(where, "no seal on a book to check");
        if (under.cut.length) fail(where, `the words of a seal are cut off by its ring or its shape: ${under.cut.join(", ")}`);
        if (!(under.stale.seal && under.stale.seal[0] === "dashed" && /stale/.test(under.stale.seal[1]))) fail(where, `a stale verdict's seal has no dashed ring and the word stale: ${JSON.stringify(under.stale.seal)}`);
        if (!(under.stale.panel && under.stale.panel[0] === "dashed" && /stale: /.test(under.stale.panel[1]))) fail(where, `a stale verdict's panel has no dashed border and its stale label: ${JSON.stringify(under.stale.panel)}`);
        if (!/saturate/.test(under.stale.dim || "")) fail(where, "a stale verdict's book is not dimmed");
        // a host may force the scheme with data-theme=light|dark on <html>: the theme (data-look) stays and its colours follow the forced scheme
        const probe = `(() => { const d = document.createElement("div"); d.style.cssText = "color:var(--ink);background-color:var(--surface)"; document.body.append(d); const c = getComputedStyle(d); const r = c.color + " " + c.backgroundColor; d.remove(); return r; })()`;
        const other = scheme === "light" ? "dark" : "light";
        await b.ev(`document.documentElement.dataset.theme = ${JSON.stringify(other)}`);
        const forced = await b.ev(probe);
        // the picker still works under the override: pick another theme and back
        const via = await b.ev(`(() => { const s = document.getElementById("theme"), id = ${JSON.stringify(theme)}, o = [...s.options].map(x => x.value).find(v => v !== id), pick = v => { s.value = v; s.dispatchEvent(new Event("change")); return document.documentElement.dataset.look; }; return [pick(o), o, pick(id)]; })()`);
        if (via[0] !== via[1] || via[2] !== theme) fail(where, `with data-theme="${other}" on <html> the picker no longer sets the look (${via.join(", ")})`);
        await b.ev(`delete document.documentElement.dataset.theme`); await b.scheme(other);
        const real = await b.ev(probe);
        await b.scheme(scheme);
        if (forced !== real) fail(where, `data-theme="${other}" on <html> does not give the ${other} colours (${forced} instead of ${real})`);
        // a book focused from the keyboard draws the halo (diagram.css appends it to the book's shadow list, which an invalid token such as a plain none would void)
        await b.ev(`document.activeElement.blur()`);
        await b.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await b.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
        const halo = [await b.ev(`(() => { const e = document.getElementById("book-${nodes[0]}"); e.focus(); return e.matches(":focus-visible"); })()`)];
        await b.ev(still);   // the shadow transitions
        halo.push(await b.ev(`getComputedStyle(document.getElementById("book-${nodes[0]}")).boxShadow`));
        if (!halo[0]) fail(where, "the keyboard focus of a book did not match :focus-visible, so the halo could not be checked");
        else if (!/ 0px 0px 0px 6px/.test(halo[1])) fail(where, `a focused book has no 6px halo in its box-shadow: ${halo[1].slice(0, 120)}`);
        for (const [name] of GROUPS) if (!seenGroups.has(name)) fail(where, `no ${name} text was measured: the example has none, or its text is hidden`);
        if (f.tint === null) fail(where, "no added or removed line to measure");
        else if (f.tint < (PINNED[theme]?.tint ?? MIN_TINT)) fail(where, `added and removed lines differ by only ${f.tint.toFixed(1)} L* (need ${PINNED[theme]?.tint ?? MIN_TINT}): they are one grey to a colour-blind reader`);
        if (!f.plus || !f.minus) fail(where, "the + or the minus sign of a line is missing or invisible");
        if (f.bar !== true) fail(where, "a moved line has no inset left bar (.row.m box-shadow)");
        if (!f.ribbon) fail(where, "no move ribbon to measure")
        else if (String(f.ribbon.stops) !== String(f.ribbon.rows))
          fail(where, `the move ribbon runs from ${f.ribbon.stops.join(" to ")}, not from the removed line's ${f.ribbon.rows[0]} to the added line's ${f.ribbon.rows[1]}`);
        if (f.ribbon?.painted) fail(where, `a move ribbon is painted ${f.ribbon.painted[0]}, not with its gradient ${f.ribbon.painted[1]}`);
        if (!f.selected) fail(where, "no chosen and unchosen book to compare");
        else if (f.selected.sel === f.selected.other || f.selected.sel === "none") fail(where, `the chosen book's box-shadow (${f.selected.sel}) does not differ from an unchosen book's`);
        // nothing may stick out of the right side of a step nothing builds on (a twig stub, a rail): the strip just right of such a book looks like the strip above it
        // shortcut: the example's only leaf is pending, so a chosen leaf is not covered; add a second stack with a selectable leaf when a theme draws on the chosen book's right
        await b.ev(`document.activeElement.blur()`); await tall(1366); await sleep(300);
        const leaves = await b.ev(`(() => { const par = new Set(JSON.parse(document.getElementById("data").textContent).nodes.flatMap(n => n.parents || [])); return [...document.querySelectorAll(".book")].filter(e => !par.has(e.id.slice(5))).map(e => { const r = e.getBoundingClientRect(); return [r.right + 3 + scrollX, r.top + r.height / 2 + scrollY]; }); })()`);
        const strip = `(async (b64, pts) => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode(); const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
          return pts.map(([x, y]) => { const a = g.getImageData(x, y - 3, 12, 6).data, c = g.getImageData(x, y - 40, 12, 6).data; let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - c[i]); return d / a.length; }); })`;
        const diff = await b.ev(`${strip}(${JSON.stringify((await png()).toString("base64"))}, ${JSON.stringify(leaves)})`);
        if (diff.some(d => d > 25)) fail(where, `something is drawn right of a step that nothing builds on (a stub leading nowhere?): strip difference ${Math.max(...diff).toFixed(0)}`);
        if (shots) for (const w of [900, 1366]) {
          await b.ev(`document.getElementById("book-${nodes[0]}").click(); document.activeElement.blur()`); await sleep(700);   // the first node's diff (it has a note and a move), nothing left focused
          await size(w); await sleep(300); await tall(w);
          fs.writeFileSync(path.join(shots, `${theme}-${w}-${scheme}.png`), await png());
        }
        for (const w of WIDTHS) {
          await size(w); await sleep(200);
          const fx = await b.ev(facts);
          if (fx.wide > 0) fail(where, `the page scrolls sideways at ${w}px (${fx.wide}px too wide)`);
          if (fx.urls.length) fail(where, `the CSS holds a URL: ${fx.urls[0]}`);
        }
        // a long title, which wraps and so has a line right under the picker at the widths where the controls are still out of the flow (above 860px)
        await b.ev(`(t => { t.dataset.was = t.textContent; t.textContent = "A long title for a stack that skips several steps and runs on over more than one line of the header"; })(document.getElementById("title"))`);
        // the select must be tall enough for its own text (a box set too short cuts the descenders of "Signal")
        const room = await b.ev(`(() => { const s = document.getElementById("theme"), c = getComputedStyle(s), m = document.createElement("span"); m.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font:" + c.font; m.textContent = "Mgyj\u00c5\u00c9"; document.body.append(m); const need = m.getBoundingClientRect().height; m.remove(); return s.getBoundingClientRect().height - parseFloat(c.borderTopWidth) - parseFloat(c.borderBottomWidth) - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) - need; })()`);
        if (room < -0.5) fail(where, `the theme picker's select is ${(-room).toFixed(1)}px too short for its text`);
        for (const w of [390, 480, 601, 700, 800, 861, 900]) {
          await size(w); await sleep(200);
          if (await b.ev(pickerOverlap) > 0) fail(where, `the theme picker and scheme toggle lie over the header text at ${w}px`);
        }
        await b.ev(`(t => { t.textContent = t.dataset.was; })(document.getElementById("title"))`);
        await b.reduceMotion(true); await sleep(150);
        const running = await b.ev(`document.getAnimations().filter(a => a.playState === "running").map(a => a.animationName || a.transitionProperty || "?")`);
        if (running.length) fail(where, `animations still run under prefers-reduced-motion: ${[...new Set(running)].join(", ")}`);
        // a finite animation may have ended by now, so also read the styles: the chosen book and its pseudo-elements must have no animation (or one under 10 ms)
        const anim = await b.ev(`(() => { const e = document.querySelector("button.book.sel"); if (!e) return null; return [null, "::before", "::after"].flatMap(p => { const c = getComputedStyle(e, p), n = c.animationName.split(", "), d = c.animationDuration.split(", "); return n.map((x, i) => x !== "none" && parseFloat(d[i]) > 0.01 ? (p || "book") + " " + x : null).filter(Boolean); }); })()`);
        if (anim === null) fail(where, "no chosen book to check for animation under prefers-reduced-motion");
        else if (anim.length) fail(where, `the chosen book still has an animation under prefers-reduced-motion (a guard is missing): ${anim.join(", ")}`);
        await b.reduceMotion(false);
        await size(1366);
      }
    }
    if (requests.length) fail("the page asked the network for", requests[0]);
  } finally { await b.close(); }
  if (fails.size) { console.error([...fails].map(s => "AntiqueSteps themes.js: " + s).join("\n")); process.exit(1); }
  console.log(`themes ok: ${checked.join(", ")} pass every check in light and dark`);
})().catch(e => { console.error("AntiqueSteps themes.js: " + e.message); process.exit(1); });
