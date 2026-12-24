// Pictures of the verdicts, to look at: node verdictshots.js PAGE.html OUTDIR [theme:scheme:width ...]   (default: library:light:1366 library:dark:1366 ocean:dark:360)
// Opens PAGE with the db stub, the comments of commentfx.js and the verdicts of verdictfx.js, chooses node C1 (a stale approval; B1 or A2 with --node), then writes
// OUTDIR/<theme>-<scheme>-<width>-diagram.png (the stack with its seals), -panel.png (the shown node's verdict panel) and -overview.png (from the stack down to the panel).
const fs = require("fs"), path = require("path"), { launch } = require("./cdp"), { install, populate } = require("./commentfx"), { addVerdicts } = require("./verdictfx");
const args = process.argv.slice(2), node = (i => i < 0 ? "C1" : args.splice(i, 2)[1])(args.indexOf("--node")), [page, out, ...rest] = args;
const specs = (rest.length ? rest : ["library:light:1366", "library:dark:1366", "ocean:dark:360"]).map(s => s.split(":"));
if (!out) { console.error("usage: verdictshots.js PAGE.html OUTDIR [--node ID] [theme:scheme:width ...]"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await launch();
  try {
    fs.mkdirSync(out, { recursive: true });
    await install(b); await b.open(page, 1366); await populate(b); await addVerdicts(b);
    await b.ev(`document.getElementById("book-${node}").click()`);
    for (const [theme, scheme, w] of specs) {
      await b.ev(`(s => { s.value = ${JSON.stringify(theme)}; s.dispatchEvent(new Event("change")); })(document.getElementById("theme"))`);
      await b.scheme(scheme); await b.cmd("Emulation.setDeviceMetricsOverride", { width: +w, height: 900, deviceScaleFactor: 1, mobile: false }); await b.ev(`document.activeElement.blur()`); await sleep(500);
      for (const [name, sel] of [["diagram", "#diagram"], ["panel", "#verdict"], ["overview", "#verdict"]]) {
        const clip = await b.ev(`(e => { const q = e.getBoundingClientRect(), p = ${JSON.stringify(name)} === "diagram" ? 16 : 0, top = ${JSON.stringify(name)} === "overview" ? document.querySelector(".shelf").getBoundingClientRect().top : q.top;
          return { x: Math.max(0, q.left + scrollX - p), y: top + scrollY - p, width: Math.min(innerWidth, q.width + 2 * p), height: q.bottom - top + 2 * p }; })(document.querySelector(${JSON.stringify(sel)}))`);
        fs.writeFileSync(path.join(out, `${theme}-${scheme}-${w}-${name}.png`), Buffer.from((await b.cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...clip, scale: 1 } })).data, "base64"));
      }
    }
  } finally { await b.close(); }
  console.log("pictures in " + out);
})().catch(e => { console.error("AntiqueSteps verdictshots.js: " + e.message); process.exit(1); });
