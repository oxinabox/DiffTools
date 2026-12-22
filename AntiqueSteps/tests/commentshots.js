// Pictures of the comment UI, to look at: node commentshots.js PAGE.html OUTDIR [theme ...]   (default themes: library ocean)
// Opens PAGE with the db stub and the comments of commentfx.js, then for each theme at 900 and 1366px wide, light and dark, writes OUTDIR/<theme>-<width>-<scheme>-<part>.png
// for the header (counter and Submit), each file box that holds a comment or the open composer, and the outdated box.
const fs = require("fs"), path = require("path"), { launch } = require("./cdp"), { install, populate } = require("./commentfx");
const [page, out, ...rest] = process.argv.slice(2), themes = rest.length ? rest : ["library", "ocean"];
if (!out) { console.error("usage: commentshots.js PAGE.html OUTDIR [theme ...]"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await launch();
  try {
    fs.mkdirSync(out, { recursive: true });
    await install(b); await b.open(page, 1366); await populate(b);
    for (const theme of themes) for (const scheme of ["light", "dark"]) for (const w of [900, 1366]) {
      await b.ev(`(s => { s.value = ${JSON.stringify(theme)}; s.dispatchEvent(new Event("change")); })(document.getElementById("theme"))`);
      await b.scheme(scheme);
      await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(400);
      // the parts: [name, selector of the elements to capture]; a file box holding comments is captured whole
      const parts = await b.ev(`(() => { const r = e => { const q = e.getBoundingClientRect(); return { x: q.left + scrollX, y: q.top + scrollY, width: q.width, height: q.height }; };
        const boxes = [...new Set([...document.querySelectorAll(".cmts,.composer")].map(e => e.closest(".file")).filter(Boolean))];
        return [["header", r(document.querySelector("body>header"))], ...boxes.map((f, i) => ["file" + i, r(f)]), ["outdated", r(document.getElementById("outdated"))]]; })()`);
      for (const [name, clip] of parts) {
        const { data } = await b.cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
        fs.writeFileSync(path.join(out, `${theme}-${w}-${scheme}-${name}.png`), Buffer.from(data, "base64"));
      }
    }
  } finally { await b.close(); }
  console.log("pictures in " + out);
})().catch(e => { console.error("AntiqueSteps commentshots.js: " + e.message); process.exit(1); });
