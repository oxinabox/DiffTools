// Test helper, loaded into the built page before probe.js, tiny.js and under.js: measureBoxes() lists every visible file box with its
// position, its preferred width (--w, flex-basis, ch in px) and whether its code area scrolls.
// These pages have no database, so the page hides its + buttons (a dead button is not shown); the layout checks measure them anyway.
document.head.append(Object.assign(document.createElement("style"), { textContent: 'html[data-db="none"] .row button.add { display: inline-block !important }' }));
const measureBoxes = () => {
  const css = e => getComputedStyle(e), within = (r, f) => r.left >= f.left - 2 && r.right <= f.right + 2;
  return [...document.querySelectorAll(".code")].filter(c => c.offsetParent).map(c => {
    const file = c.closest(".file"), f = file.getBoundingClientRect(), box = c.getBoundingClientRect();
    const rows = [...c.querySelectorAll(".row")].filter(r => r.offsetParent), first = rows[0];
    const n = first.querySelector(".n").getBoundingClientRect(), s = first.querySelector(".s").getBoundingClientRect(), code = first.querySelector("pre").getBoundingClientRect();
    const span = document.createElement("span"); span.style.cssText = "position:absolute;visibility:hidden;white-space:pre"; span.textContent = "0".repeat(100); file.append(span);
    const ch = span.getBoundingClientRect().width / 100; span.remove();
    return { id: first.id, path: file.querySelector("h4").firstChild.textContent, diffset: file.closest(".diffset").id,
      top: f.top, left: f.left, right: f.right, width: f.width, height: f.height, ch, w: parseFloat(file.style.getPropertyValue("--w")), basis: parseFloat(css(file).flexBasis),
      scrolls: c.scrollWidth > c.clientWidth, overflow: css(c).overflowX, inFile: within(box, f),
      full: rows.every(r => r.offsetWidth === c.scrollWidth), gutter: n.left >= box.left && n.right <= box.right && code.left >= s.right,
      longest: Math.max(...rows.map(r => r.querySelector("pre").textContent.length)),
      // each line's text, hunk labels included, fits its cell, and the + button (a hunk header has none) sits left of the line numbers
      clear: rows.every(r => { const p = r.querySelector("pre"); const bt = r.querySelector("button"); return p.scrollWidth <= p.clientWidth && (!bt || bt.getBoundingClientRect().right <= r.querySelector(".n").getBoundingClientRect().left + .5); }),
      // a note or a move tag is inside its box, not past its edge
      notesIn: [...c.querySelectorAll(".note, .tag")].filter(x => x.offsetParent).every(x => within(x.getBoundingClientRect(), f)) };
  });
};
// Does a ribbon's gradient run from its source end (the removed colour) to its destination end (the added one)? Across a gap:
// level, between the two facing edges. Through the gutter: upright, from the moved-from rows to the moved-to rows.
const checkGradient = p => {
  const g = document.getElementById(p.getAttribute("fill").slice(5, -1)), o = p.closest("svg").getBoundingClientRect(), [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map(a => +g.getAttribute(a));
  const [fa, fz, ta, tz] = p.dataset.rows.split(",").map(i => document.getElementById(i)), fb = fa.closest(".file").getBoundingClientRect(), tb = ta.closest(".file").getBoundingClientRect();
  const across = Math.abs(fb.top - tb.top) < 1 && (fb.right <= tb.left || tb.right <= fb.left), east = fb.right <= tb.left, near = (a, b) => Math.abs(a - b) <= 1;
  const mid = (a, z) => (a.getBoundingClientRect().top + z.getBoundingClientRect().bottom) / 2 - o.top;
  const ends = across ? y1 === y2 && near(x1 + o.left, east ? fb.right : fb.left) && near(x2 + o.left, east ? tb.left : tb.right)
                      : x1 === x2 && near(y1, mid(fa, fz)) && near(y2, mid(ta, tz));
  const stops = [...g.querySelectorAll("stop")].map(s => s.getAttribute("offset") + " " + s.getAttribute("style"));
  return { way: across ? east ? "east" : "west" : "gutter", ok: ends && /^0 .*--del/.test(stops[0]) && /^1 .*--add/.test(stops.at(-1)), xy: [x1, y1, x2, y2] };
};
