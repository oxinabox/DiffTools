// The + of a code line, in chromium against the db stub: node plus.js PAGE.html. PAGE is the built example page. In every theme, at 320 and 1366 px, in the node's diff and in a commit's:
//  - it sits left of the line numbers, at the same place on added, removed and unchanged lines, and covers neither the numbers nor the sign;
//  - it stays there, on top, when the code is scrolled sideways; it is hidden until its line is hovered or it has the focus;
//  - it is not part of what is copied when code is selected.
// Exits 1 and lists every failure.
const { launch } = require("./cdp"), fx = require("./commentfx");
const [page] = process.argv.slice(2);
if (!page) { console.error("usage: plus.js PAGE.html"); process.exit(2); }
const q = JSON.stringify, sleep = ms => new Promise(r => setTimeout(r, ms));

const places = `[...document.querySelectorAll(".diffset")].filter(d => d.checkVisibility()).map(d => {
  const R = e => e.getBoundingClientRect(), rows = [...d.querySelectorAll(".row")].filter(r => r.offsetParent && r.querySelector("button.add"));
  const bad = rows.filter(r => { const b = R(r.querySelector("button.add")), ns = [...r.querySelectorAll(".n")].map(R), s = R(r.querySelector(".s")), p = R(r.querySelector("pre"));
    return !(b.width >= 34 && b.height >= 22 && b.left >= R(r).left && b.right <= ns[0].left + 0.5 && ns[0].right <= ns[1].left + 0.5 && ns[1].right <= s.left + 0.5 && s.right <= p.left + 0.5); });
  const heads = [...d.querySelectorAll(".row.h")].filter(r => r.offsetParent), numbers = new Set([...rows, ...heads].map(r => Math.round(R(r.querySelector(".n")).left - R(r).left)));
  return { commit: !!d.dataset.commit, kinds: ["a", "d", ""].filter(k => rows.some(r => k ? r.classList.contains(k) : !r.matches(".a,.d"))).length, bad: bad.length, at: new Set(rows.map(r => Math.round(R(r.querySelector("button.add")).left - R(r).left))).size, numbers: numbers.size };
})`;
// the first box whose code is wider than it, scrolled to its end: is the + of a line still in the box, and what one would press?
const scrolled = `(() => { const c = [...document.querySelectorAll(".code")].find(c => c.checkVisibility() && c.scrollWidth > c.clientWidth + 60); if (!c) return null;
  const x = [...c.querySelectorAll("button.add")].find(x => x.offsetParent); x.closest(".row").scrollIntoView({ block: "center" }); c.scrollLeft = 9999; if (c.scrollLeft < 50) return "not scrolled"; const b = x.getBoundingClientRect(), f = c.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), got = hit === x; const at = [b.left >= f.left, b.right <= f.left + 50, got]; c.scrollLeft = 0; return at; })()`;

(async () => {
  const b = await launch(), fails = new Set(), fail = (...p) => fails.add(p.join(" "));
  const same = (where, got, want) => { if (q(got) !== q(want)) fail(`${where}: got ${q(got)}, wanted ${q(want)}`); };
  try {
    await fx.install(b);
    for (const w of [320, 1366]) {
      await b.open(page, w); await fx.until(b, `document.documentElement.dataset.db === "ok"`, "the db handle");
      await b.ev(`document.querySelector("section.node details").open = true`);
      for (const theme of await b.ev(`JSON.parse(document.getElementById("data").textContent).themes.map(t => t.id)`)) {
        const at = `${theme} at ${w}px`;
        await b.ev(`(s => { s.value = ${q(theme)}; s.dispatchEvent(new Event("change")); })(document.getElementById("theme"))`); await sleep(60);
        const all = await b.ev(places);
        same(`${at}: a node's diff and a commit's are measured`, [all.some(d => d.commit), all.some(d => !d.commit && d.kinds === 3)], [true, true]);
        for (const d of all) same(`${at}, ${d.commit ? "commit" : "node"}: rows with a + that is not clear of the numbers and the sign; places of the +; places of the numbers, hunk headers' too`, [d.bad, d.at, d.numbers], [0, 1, 1]);
        same(`${at}: with the code scrolled to its end the + is at the box's left edge, and on top`, await b.ev(scrolled), [true, true, true]);
      }
    }
    // hidden until hovered or focused
    const plus = `document.querySelector("#A1-all .row.a button.add")`, shown = () => b.ev(`getComputedStyle(${plus}).opacity`);
    await b.ev(`${plus}.closest(".row").scrollIntoView({ block: "center" })`);
    // headless Chromium has no pointer that hovers, so the page's touch rule is on: see it, then take it out for the rest
    same("on a touch screen the + is faintly visible", await b.ev(`[matchMedia("(hover:none)").matches, getComputedStyle(${plus}).opacity]`), [true, "0.85"]);
    await b.ev(`for (const s of document.styleSheets) for (let i = s.cssRules.length; i--;) if (/hover: ?none/.test(s.cssRules[i].conditionText)) s.deleteRule(i)`);
    same("at rest the + is hidden", await shown(), "0");
    const [x, y] = await b.ev(`(r => [r.left + 20, r.top + r.height / 2])(${plus}.closest(".row").querySelector("pre").getBoundingClientRect())`);
    await b.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await sleep(100); same("with the pointer on its line it shows", await shown(), "1");
    await b.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 }); await sleep(100); same("then not", await shown(), "0");
    for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });   // so that the focus below is a keyboard's
    await b.ev(`${plus}.focus()`); same("with the keyboard's focus it shows", await shown(), "1");
    // copying: removed lines have no + of their own
    const copied = await b.ev(`(() => { const rows = [...document.querySelectorAll("#A1-all .row.d")].slice(0, 2), r = document.createRange(); r.setStartBefore(rows[0]); r.setEndAfter(rows.at(-1)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return [s.toString().includes(rows[0].querySelector("pre").textContent), s.toString().includes("+"), rows.some(r => r.querySelector("pre").textContent.includes("+"))]; })()`);
    same("the selected code is copied, without the +", copied, [true, false, false]);
  } catch (e) { fail("crashed: " + (e.stack || e)); }
  finally { await b.close(); }
  if (fails.size) { console.error("plus.js: " + fails.size + " failure(s):\n  " + [...fails].join("\n  ")); process.exit(1); }
  console.log("plus.js ok");
})();
