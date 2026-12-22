// Regression dump: node styles.js PAGE.html OUTDIR [--hide SELECTOR] [--widths 900,1366,1920]
// For each width and colour scheme, and for each node's book in turn, writes OUTDIR/<width>-<scheme>-<node>.json (the computed style of every
// element and of its ::before and ::after, without custom properties (--x: a refactor renames them; what they paint is in the other properties), keyed by the element's path: {els: {path: n}, styles: [the distinct computed styles]}) and .png (a
// screenshot of the whole page). compare.sh diffs two such
// directories, built from two commits of the page. --hide: elements matching SELECTOR are left out of the dump and made invisible in the
// screenshot (they must not move anything: the theme picker is absolutely positioned), so a page that has them compares with one that has not.
const fs = require("fs"), path = require("path"), { launch } = require("./cdp");
const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const hide = opt("--hide"), widths = (opt("--widths") || "900,1366,1920").split(",").map(Number), [page, out] = args;
if (!page || !out) { console.error("usage: styles.js PAGE.html OUTDIR [--hide SELECTOR] [--widths 900,1366,1920]"); process.exit(2); }

// Runs in the page. A path like html:1>body:2>header:1>div#x:1 names an element; its pseudo-elements are "path::before" and "path::after".
// Elements with the same style share one entry of `styles` (a page has hundreds of rows alike), which keeps the dump small.
const dump = `((hide) => {
  const els = {}, styles = [], seen = new Map(), key = el => { const p = []; for (let e = el; e && e !== document; e = e.parentElement) p.unshift(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + ":" + ([...(e.parentElement?.children || [])].indexOf(e) + 1)); return p.join(">"); };
  const id = cs => { const o = {}; for (const n of cs) if (!n.startsWith("--")) o[n] = cs.getPropertyValue(n); const s = JSON.stringify(o); if (!seen.has(s)) { seen.set(s, styles.length); styles.push(o); } return seen.get(s); };
  for (const el of document.querySelectorAll("*")) {
    if (hide && el.closest(hide)) continue;
    const k = key(el); els[k] = id(getComputedStyle(el));
    for (const p of ["::before", "::after"]) { const cs = getComputedStyle(el, p); if (cs.content !== "none" && cs.content !== "normal") els[k + p] = id(cs); }
  }
  return { els, styles };
})(${JSON.stringify(hide)})`;

(async () => {
  const b = await launch(); fs.mkdirSync(out, { recursive: true });
  try {
    for (const w of widths) {
      await b.open(page, w);
      if (hide) await b.ev(`document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(hide + "{visibility:hidden!important}")} }))`);
      const nodes = await b.ev(`[...document.querySelectorAll("#diagram button.book")].map(x => x.id.slice(5))`);
      for (const scheme of ["light", "dark"]) {
        await b.scheme(scheme);
        for (const n of nodes.length ? nodes : [null]) {
          if (n) await b.ev(`document.getElementById("book-${n}").click()`);
          await new Promise(r => setTimeout(r, 400));   // the books' .12s transition has ended; the ribbons are redrawn
          const name = `${w}-${scheme}-${n || "none"}`;
          fs.writeFileSync(path.join(out, name + ".json"), JSON.stringify(await b.ev(dump)));
          fs.writeFileSync(path.join(out, name + ".png"), await b.shot());
        }
      }
    }
  } finally { await b.close(); }
})().catch(e => { console.error("AntiqueSteps styles.js: " + e.message); process.exit(1); });
