// Changed pictures in the diffs: node pictures.js PAGE.html [OUTDIR]. PAGE is built from example/pictures-stack.json with --node P1.
//  - each box has the sides there are, with label, pixels, bytes and alt text, in the whole diff and in the commit's;
//  - at 1366px Before and After sit side by side, at 360px one under the other, and the page never scrolls sideways;
//  - nothing moves when the pictures arrive, also when one has another shape than its header said (a rotated photo): every box and ribbon is where it was while they were still loading;
//  - a press, by mouse or by Enter, shows a picture at full size inside its box, a second one makes it small again, and the ribbons follow.
// OUTDIR gets p1-WIDTH.png and p1-full.png, to look at.
const fs = require("fs"), path = require("path"), assert = require("node:assert/strict"), { launch } = require("./cdp");
const [page, out] = process.argv.slice(2);
if (!page) { console.error("usage: pictures.js PAGE.html [OUTDIR]"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BOXES = `[...document.querySelectorAll("#P1-all .file")]`, PICS = `[...document.querySelectorAll("#P1-all .pic img")]`;
const facts = `(() => { const at = e => { const r = e.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10); };
  return { boxes: ${BOXES}.map(at), figures: [...document.querySelectorAll("#P1-all figure")].map(at), pics: ${PICS}.map(at), ribbons: [...document.querySelectorAll("#P1-all path.ribbon")].map(p => p.getAttribute("d")),
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`;
// how far the ribbon's start is from the top of the first moved row
const OFF = `(() => { const p = document.querySelector("#P1-all path.ribbon"), row = document.getElementById(p.dataset.rows.split(",")[0]);
  return Math.abs(parseFloat(p.getAttribute("d").slice(1).split(" ")[1]) - (row.getBoundingClientRect().top - document.getElementById("P1-all").getBoundingClientRect().top)); })()`;
(async () => {
  const b = await launch();
  const until = async (expression, what) => { for (let i = 0; i < 100; i++) { if (await b.ev(expression)) return; await sleep(100); } throw new Error("still waiting for: " + what); };
  const shot = async name => { if (out) fs.writeFileSync(path.join(out, name), await b.shot()); };
  try {
    let held = [], hold = true;
    b.on("Fetch.requestPaused", ({ requestId }) => { if (hold) held.push(requestId); else b.cmd("Fetch.continueRequest", { requestId }); });
    await b.cmd("Fetch.enable", { patterns: [{ urlPattern: "*/img/*" }] });
    for (const [width, square] of [[1366, true], [1366], [360]]) {
      hold = true; held = [];
      // the window is as high as the page, so that no picture waits for a scroll; not through open(), which waits for the pictures
      await b.cmd("Emulation.setDeviceMetricsOverride", { width, height: 9000, deviceScaleFactor: 1, mobile: false });
      await b.cmd("Page.navigate", { url: "file://" + path.resolve(page) });
      await until(`document.querySelectorAll("#P1-all .pic img").length > 0`, "the pictures' boxes");
      for (let i = 0; i < 100 && held.length < 4; i++) await sleep(50);
      await sleep(300);
      assert.ok(held.length >= 4 && await b.ev(`${PICS}.every(i => !i.naturalWidth)`), `at ${width}px the pictures are held back (${held.length})`);
      const before = await b.ev(facts);
      hold = false; for (const requestId of held) {
        if (square) await b.cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "image/gif" }], body: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" });  // 1 × 1
        else await b.cmd("Fetch.continueRequest", { requestId }); }
      await until(`${PICS}.every(i => i.naturalWidth)`, "every picture to load"); await sleep(300);
      const after = await b.ev(facts);
      assert.deepEqual(after, before, `at ${width}px nothing moves when the pictures load${square ? ", each in another shape than expected" : ""}`);
      if (square) assert.deepEqual(await b.ev(`(i => { const fit = getComputedStyle(i).objectFit; i.parentElement.click(); const r = i.getBoundingClientRect(); return [fit, r.width, r.height]; })(${PICS}[0])`), ["contain", 1, 1], "it is not stretched, and a press shows its true shape");
      else assert.ok(after.ribbons.length === 1 && await b.ev(OFF) < 1, `at ${width}px the ribbon is on its rows`);
      assert.ok(after.wide <= 0, `at ${width}px the page scrolls sideways by ${after.wide}px`);
      const [glowOld, glowNew] = after.figures;
      if (width === 1366) assert.ok(glowOld[1] === glowNew[1] && glowOld[0] + glowOld[2] < glowNew[0], `Before and After are side by side: ${JSON.stringify([glowOld, glowNew])}`);
      else assert.ok(glowOld[0] === glowNew[0] && glowOld[1] + glowOld[3] < glowNew[1], `Before is above After: ${JSON.stringify([glowOld, glowNew])}`);
      assert.ok(after.pics.every(([x, , w, h]) => x >= 0 && x + w <= width && h <= 421 && w > 60), `every picture is in the window: ${JSON.stringify(after.pics)}`);
      assert.match(await b.ev(`getComputedStyle(document.querySelector("#P1-all .pic")).backgroundImage`), /^repeating-conic-gradient/, "squares behind a picture that is see-through");
      await shot(`p1-${width}.png`);
    }

    await b.cmd("Emulation.setDeviceMetricsOverride", { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    const texts = scope => b.ev(`Object.fromEntries([...document.querySelectorAll("${scope} .file")].filter(f => f.querySelector("figure")).map(f => [f.querySelector("h4").textContent,
      [...f.querySelectorAll("figure")].map(g => [g.querySelector("figcaption").textContent.replace(/ [\\d.]+ (kB|bytes)$/, " N $1"), g.querySelector("img")?.alt ?? g.querySelector("p").textContent])]))`);
    const want = {
      "plots/glow.pngedit": [["Before · 1600 × 900 px · N kB", "plots/glow.png, before"], ["After · 1600 × 1000 px · N kB", "plots/glow.png, after"]],
      "plots/ring.pngdeleted": [["Before · 640 × 400 px · N kB", "plots/ring.png, before"]],
      "plots/shine.pngnew": [["After · 640 × 400 px · N kB", "plots/shine.png, after"]],
      "plots/unobtainium-hum.pngedit": [["Renamed from plots/hum.png, content unchanged · 640 × 400 px · N kB", "plots/unobtainium-hum.png"]] };
    assert.deepEqual(await texts("#P1-all"), want, "the whole diff");
    await b.ev(`document.querySelectorAll("#node-P1 .commits details").forEach(d => d.open = true)`);
    assert.deepEqual(await texts("#node-P1 .commits"), want, "the commit's diff");
    await b.ev(`document.querySelectorAll("#node-P1 .commits details").forEach(d => d.open = false)`);

    const one = `(b => ({ pressed: b.getAttribute("aria-pressed"), w: b.firstChild.getBoundingClientRect().width, scrolls: (b.parentElement.scrollLeft = 50, b.parentElement.scrollLeft) === 50 }))(document.querySelector("#P1-all .pic"))`;
    const small = await b.ev(one);
    assert.ok(small.pressed === "false" && small.w < 1600 && !small.scrolls, `small at first: ${JSON.stringify(small)}`);
    const point = await b.ev(`(e => { e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; })(document.querySelector("#P1-all .pic"))`);
    for (const type of ["mousePressed", "mouseReleased"]) await b.cmd("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    await sleep(400);
    assert.deepEqual(await b.ev(one), { pressed: "true", w: 1600, scrolls: true }, "a click shows the full size, which scrolls in its box");
    assert.ok(await b.ev(OFF) < 1 && (await b.ev(facts)).wide <= 0, "the ribbon follows its rows down, and the page does not scroll sideways");
    await shot("p1-full.png");
    assert.equal(await b.ev(`document.activeElement.className`), "pic", "the pressed picture has the focus");
    for (const type of ["keyDown", "keyUp"]) await b.cmd("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) });
    await sleep(400);
    assert.deepEqual(await b.ev(one), small, "Enter makes it small again");
    assert.ok(await b.ev(OFF) < 1, "and the ribbon follows its rows back up");
    console.log("pictures ok");
  } finally { await b.close(); }
})().catch(e => { console.error("AntiqueSteps pictures.js: " + e.message); process.exit(1); });
