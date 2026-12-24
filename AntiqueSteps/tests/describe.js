// A node's description in a real page: node describe.js PAGE.html NODE OTHER_NODE [OUT.png [WIDTH]]
// Hostile text in it runs nothing and leaves the node's structure whole, its fold-outs stay open when the reader leaves the node and comes back,
// its pictures load, and the page does not scroll sideways. OUT.png is a picture of the description, to look at.
const fs = require("fs"), assert = require("node:assert/strict"), { launch } = require("./cdp");
const [page, node, other, out, width = 1366] = process.argv.slice(2);
if (!other) { console.error("usage: describe.js PAGE.html NODE OTHER_NODE [OUT.png [WIDTH]]"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await launch(), pick = id => b.ev(`document.getElementById("book-${id}").click()`), folds = `[...document.querySelectorAll("#node-${node} .desc details")]`;
  try {
    await b.open(page, +width); await pick(node); await sleep(300);
    assert.equal(await b.ev(`document.querySelector("#node-${node} > .node-body > .desc:first-child + #verdict + *") !== null`), true, "the description is the node's first box, and closed before the verdict");
    const n = await b.ev(`${folds}.length`);
    assert.ok(n > 0, "the page under test has a fold-out");
    await b.ev(`${folds}[0].open = true`); await sleep(100); await pick(other); await sleep(100); await pick(node); await sleep(300);
    assert.equal(await b.ev(`${folds}[0].open`), true, "a fold-out stays open");
    await b.ev(`${folds}.forEach(d => d.open = true); document.querySelectorAll(".desc img").forEach(i => i.loading = "eager")`); await sleep(500);
    assert.deepEqual(await b.ev(`[...document.querySelectorAll(".desc img")].filter(i => !i.naturalWidth).map(i => i.src)`), [], "every picture loads");
    await b.ev(`document.querySelectorAll(".desc *").forEach(e => { for (const t of ["click", "mouseover", "error", "load", "toggle"]) if (e.tagName !== "A") e.dispatchEvent(new Event(t)); })`);
    assert.equal(await b.ev("typeof window.__pwn"), "undefined", "nothing in the description ran");
    for (const w of [360, 900, 1366]) {
      await b.cmd("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(200);
      const right = await b.ev(`(d => Math.round(d.getBoundingClientRect().right))(document.querySelector(".desc"))`);
      assert.ok(right <= w, `at ${w}px the description ends at ${right}px`);
      assert.equal(await b.ev(`(d => d.scrollWidth > d.clientWidth)(document.querySelector(".desc"))`), false, `at ${w}px nothing sticks out of the description`);
    }
    if (out) {
      await b.cmd("Emulation.setDeviceMetricsOverride", { width: +width, height: 900, deviceScaleFactor: 1, mobile: false });
      await b.ev(`${folds}.slice(1).forEach(d => d.open = false)`); await sleep(300);
      const clip = await b.ev(`((n, v) => { const a = n.getBoundingClientRect(), z = v.getBoundingClientRect(); return { x: a.left + scrollX, y: a.top + scrollY, width: a.width, height: Math.min(1100, z.bottom - a.top) }; })(document.getElementById("node-${node}"), document.getElementById("verdict"))`);
      fs.writeFileSync(out, Buffer.from((await b.cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...clip, scale: 1 } })).data, "base64"));
    }
  } finally { await b.close(); }
  console.log("AntiqueSteps describe.js: OK");
})().catch(e => { console.error("AntiqueSteps describe.js: " + e.message); process.exit(1); });
