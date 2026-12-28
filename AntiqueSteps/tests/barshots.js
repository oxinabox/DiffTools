// The README's pictures of the bar with Submit and of a line's +: node barshots.js PAGE.html OUTDIR [all]. With `all`, both in every theme and scheme, and on a 320px window, to look at.
const fs = require("fs"), { launch } = require("./cdp"), fx = require("./commentfx");
const [page, out, all] = process.argv.slice(2);
if (!out) { console.error("usage: barshots.js PAGE.html OUTDIR [all]"); process.exit(2); }
(async () => {
  const b = await launch(), sleep = ms => new Promise(r => setTimeout(r, ms));
  const pic = async name => fs.writeFileSync(`${out}/${name}.png`, Buffer.from((await b.cmd("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const look = async (theme, scheme) => { await b.scheme(scheme); await b.ev(`(() => { const s = document.getElementById("theme"); s.value = "${theme}"; s.dispatchEvent(new Event("change")); })()`); await sleep(500); };
  // two comments and a verdict, the first changed line in the middle of the window; the pointer on a line, as on a computer (headless Chromium has none that hovers, so the page's touch rule goes)
  const open = async (w, h) => {
    await b.open(page, w, h); await fx.until(b, `document.documentElement.dataset.db === "ok"`, "the db handle");
    await b.ev(`for (const s of document.styleSheets) for (let i = s.cssRules.length; i--;) if (/hover: ?none/.test(s.cssRules[i].conditionText)) s.deleteRule(i)`);
    if (all) { await sleep(300); await pic(`bar-${w}-quiet`); }
    await fx.comment(b, "d", 0, "Why was this dropped?"); await fx.comment(b, "a", 4, "This one reads well."); await b.ev(`document.querySelector('.vbtns [data-v="changes"]').click()`); await fx.until(b, `/2 comments, 1 verdict, not submitted$/.test(document.getElementById("count").textContent)`, "the count"); };
  const point = async () => { await b.ev(`document.activeElement.blur(); ${fx.row("a", 1)}.scrollIntoView({ block: "center" })`); const [x, y] = await b.ev(`(r => [r.left + 60, r.top + r.height / 2])(${fx.row("a", 1)}.querySelector("pre").getBoundingClientRect())`); await b.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await sleep(200); };
  try {
    await fx.install(b);
    if (all) for (const [w, h] of [[1366, 620], [320, 620]]) { await open(w, h);
      for (const t of await b.ev(`JSON.parse(document.getElementById("data").textContent).themes.map(t => t.id)`)) for (const s of ["light", "dark"]) { await look(t, s); await point(); await pic(`bar-${w}-${t}-${s}`); } }
    else { await open(1100, 420); await look("library", "light"); await point(); await pic("submit-bar"); await open(700, 340); await look("nocturne", "dark"); await point(); await pic("line-plus-dark"); }
  } finally { await b.close(); }
})();
