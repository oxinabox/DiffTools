// The README's pictures of the read marks: node markshots.js PAGE.html OUTDIR [all]. The marks are markfx.js's. With `all`, the diagram and a file's header in every theme and scheme, to look at.
const fs = require("fs"), { launch } = require("./cdp"), fx = require("./commentfx"), { addVerdicts } = require("./verdictfx"), { addMarks } = require("./markfx");
const [page, out, all] = process.argv.slice(2);
if (!out) { console.error("usage: markshots.js PAGE.html OUTDIR [all]"); process.exit(2); }
(async () => {
  const b = await launch(), sleep = ms => new Promise(r => setTimeout(r, ms));
  // from the top of element `from` to the bottom of element `to`
  const pic = async (name, w, from, to) => { const [y, h] = await b.ev(`(() => { const a = document.querySelector(${JSON.stringify(from)}).getBoundingClientRect().top + scrollY, z = document.querySelector(${JSON.stringify(to)}).getBoundingClientRect().bottom + scrollY; return [a - 8, z - a + 16]; })()`);
    fs.writeFileSync(`${out}/${name}.png`, Buffer.from((await b.cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y, width: w, height: h, scale: 1 } })).data, "base64")); };
  const look = async (theme, scheme) => { await b.scheme(scheme); await b.ev(`(() => { const s = document.getElementById("theme"); s.value = "${theme}"; s.dispatchEvent(new Event("change")); })()`); await sleep(500); };
  try {
    await fx.install(b); await b.open(page, 1366); await addVerdicts(b); await addMarks(b);
    const themes = await b.ev(`JSON.parse(document.getElementById("data").textContent).themes.map(t => t.id)`);
    if (all) for (const t of themes) for (const s of ["light", "dark"]) { await look(t, s); await pic(`marks-${t}-${s}`, 1366, ".shelf", "section.node>header"); }
    else {
      await look("library", "light"); await pic("marks-library", 1366, ".shelf", "section.node>header"); await pic("marks-files", 1366, "#A1-all", "#A1-all .file:nth-of-type(2)");
      await look("nocturne", "dark"); await pic("marks-nocturne-dark", 1366, ".shelf", "section.node>header");
      await b.open(page, 360); await addVerdicts(b); await addMarks(b); await look("library", "light"); await pic("marks-360", 360, "section.node>header", "section.node>header");
    }
  } finally { await b.close(); }
})();
