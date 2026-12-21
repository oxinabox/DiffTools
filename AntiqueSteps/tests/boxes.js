// Test helper, loaded into the built page before probe.js and tiny.js: measureBoxes() lists every visible file box with its
// position, its preferred width (--w, flex-basis, ch in px) and whether its code area scrolls.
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
      // each line's text, hunk labels included, fits its cell, and the + button sits right of the cell
      clear: rows.every(r => { const p = r.querySelector("pre"); return p.scrollWidth <= p.clientWidth && r.querySelector("button").getBoundingClientRect().left >= p.getBoundingClientRect().right - .5; }),
      // a note or a move tag is inside its box, not past its edge
      notesIn: [...c.querySelectorAll(".note, .tag")].filter(x => x.offsetParent).every(x => within(x.getBoundingClientRect(), f)) };
  });
};
