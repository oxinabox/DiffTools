// Run in the built example page by check.sh, after the page script: selects each node in turn the way a reader does (a click on
// its book), measures what the page does, and logs it all into <pre id="probe">. Only one node is in the DOM at a time, so each
// probe selects its node first, and the node's HTML is kept in `html` before anything is expanded.
const $ = id => document.getElementById(id), css = e => getComputedStyle(e);
const pick = id => { $("book-" + id).click(); return $("node-" + id); };
const state = () => ({ pressed: [...document.querySelectorAll("#diagram .book[aria-pressed=true]")].map(b => b.id),
  sections: [...document.querySelectorAll("section.node")].map(s => s.id), focus: document.activeElement.id });

// Selection: exactly one pressed book and one section, whatever is clicked; the selected book stays; pending books are not controls.
const books = [...document.querySelectorAll("#diagram .book")];
const log = { initial: state(), tabStops: books.filter(b => b.tabIndex === 0).map(b => b.id), tags: Object.fromEntries(books.map(b => [b.id, b.tagName])), steps: [] };
const before = $("node-A1"); $("book-A1").click(); log.sameNodeAfterClickingTheSelected = $("node-A1") === before;
for (const id of ["A2", "A2", "C1", "D", "E", "B1"]) { $("book-" + id).click(); log.steps.push([id, state()]); }
$("book-A2").focus(); $("book-A2").click(); log.focusKept = document.activeElement.id;

const html = {}, out = {};
// A1: row colours; the move ribbon follows its row when lines above show; the greedy file order's arrow length.
html.A1 = pick("A1").outerHTML; out.arrows = $("A1-all").dataset.arrows;
const bg = s => css(document.querySelector("#A1-all " + s)).backgroundColor;
const colours = { movedFrom: bg(".row.m.d"), removed: bg(".row.d:not(.m)"), movedTo: bg(".row.m.a"), added: bg(".row.a:not(.m)") };
const ribbonOnRow = () => { const box = $("A1-all").getBoundingClientRect(), y = $("A1-all-f1-r0").closest(".file").querySelector(".row.m.d").getBoundingClientRect().top - box.top;
  return { y, onRow: [...document.querySelectorAll("#A1-all path.ribbon")].some(p => Math.abs(+p.getAttribute("d").match(/^M[\d.]+ ([\d.]+)/)[1] - y) < 1) }; };
const reveal = { ribbonBefore: ribbonOnRow() };
$("A1-all-f1-r0").querySelector("pre.gap").dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.ribbonAfter = ribbonOnRow();

// A2: hidden lines. catalogue.py (f0) hides new lines 10-22 above its second hunk header (r10), and 30-31 below.
html.A2 = pick("A2").outerHTML;
const head = $("A2-all-f0-r10").querySelector("pre.gap"), gap = $("A2-all-f0-g10");
const own = () => [...document.querySelectorAll("#A2-all .row")].filter(r => !r.closest(".gaprows")).map(r => r.id);
const shown = () => ({ hidden: gap.hidden, visible: $("A2-all").innerText.includes("entry_12"), expanded: head.getAttribute("aria-expanded"), focus: document.activeElement === head });
const press = k => { head.focus(); head.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); return shown(); };
Object.assign(reveal, { label: head.textContent, load: shown() }); const ownBefore = own();
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.opened = shown();
reveal.rows = [...gap.querySelectorAll(".row")].map(r => [...[...r.children].slice(0, 4).map(c => c.textContent), r.id]);
reveal.ownSame = JSON.stringify(own()) === JSON.stringify(ownBefore) && ownBefore.length > 0;
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.closed = shown();
reveal.enter = press("Enter"); reveal.space = press(" ");
reveal.below = { hidden: $("A2-all-f0-g30").hidden, note: $("A2-all-f0-g30").textContent.includes("opens the lines hidden") };
// The hidden lines of the commits' own diffs: opened, and every one as [commit, path, line, text].
const commitGaps = [...document.querySelectorAll("#review [data-commit] pre.gap")], gapBox = commitGaps.map(g => $(g.getAttribute("aria-controls")));
const wasHidden = gapBox.map(b => b.hidden); commitGaps.forEach((g, i) => wasHidden[i] && g.dispatchEvent(new MouseEvent("click", { bubbles: true })));
reveal.commits = { gaps: gapBox.length, hidden: wasHidden.filter(Boolean).length, stillHidden: gapBox.filter(b => b.hidden).length,
  rows: gapBox.flatMap(b => [...b.querySelectorAll(".row")].map(r => [r.closest("[data-commit]").dataset.commit, r.dataset.path, +r.dataset.line, r.querySelector("pre").textContent])) };
// words.py: each changed row's code text, and its changed-word spans with their backgrounds.
const wordsBox = [...document.querySelectorAll("#A2-all .file")].find(f => f.querySelector("h4").firstChild.textContent === "words.py");
const words = [...wordsBox.querySelectorAll(".row.a, .row.d")].map(r => { const p = r.querySelector("pre");
  return { id: r.id, sign: r.className.slice(-1), text: p.textContent, pre: css(p).backgroundColor, others: [...p.querySelectorAll(":not(span.w)")].filter(e => css(e).backgroundColor !== "rgba(0, 0, 0, 0)").length,
           wSyntax: p.querySelectorAll("span.w > span[class^=t-]").length,
           lone: [...p.querySelectorAll("*")].concat(p).some(e => [...e.childNodes].some(t => t.nodeType === 3 && /\p{Cs}/u.test(t.data))),
           spans: [...p.querySelectorAll("span.w")].map(s => [s.textContent, css(s).backgroundColor, css(s).textDecorationLine]) }; });
const movedWords = document.querySelectorAll(".row.m .w").length;
// Syntax classes of zeta.jl, zeta.dyad and zz.kryptonite rows, hidden ones included: [id, sign, text, runs], where runs is the
// class letter of each character's nearest t-* span ('.' if none), run-length coded, e.g. "k8.14c26".
const syntax = [...document.querySelectorAll("#A2-all .file")].filter(f => ["zeta.jl", "zeta.dyad", "zz.kryptonite"].includes(f.querySelector("h4").firstChild.textContent))
  .flatMap(f => [...f.querySelectorAll(".row")].filter(r => !r.classList.contains("h")).map(r => { const p = r.querySelector("pre");
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) texts.push(walk.currentNode);
    const letters = texts.map(t => (t.parentElement.closest("pre [class^=t-]")?.className.slice(2) ?? ".").repeat(t.data.length)).join("");
    return [r.id, r.className.slice(-1), p.textContent, letters.replace(/(.)\1*/g, m => m[0] + m.length)]; }));

// B1: tables.gen.txt is generated: folded at load, and its button shows and hides its rows.
html.B1 = pick("B1").outerHTML;
const genBox = [...document.querySelectorAll("#B1-all .file")].find(f => f.querySelector("h4").firstChild.textContent === "tables.gen.txt");
const genButton = genBox.querySelector("button.show-gen"), genCode = genBox.querySelector(".code");
// `shown` is what is rendered: a folded box has no height, whatever its hidden attribute says (display: grid once overrode it).
const genState = () => ({ hidden: genCode.hidden, shown: genCode.getBoundingClientRect().height > 0, expanded: genButton.getAttribute("aria-expanded"), label: genButton.textContent });
const generated = { load: genState() };
genButton.click(); generated.opened = genState(); generated.rows = [...genCode.querySelectorAll(".row pre")].map(p => p.textContent);
genButton.click(); generated.closed = genState();
html.C1 = pick("C1").outerHTML;

// Layout of every node, with every commit diff and every hidden line shown (tests/boxes.js measures the boxes): do rows span the box's
// scrollable width, are the line numbers and the start of the code in view at scrollLeft 0, and do the ribbons meet their rows?
const vw = document.documentElement.clientWidth, margins = [], ribbons = [], docScrolls = [];
// Where a ribbon's two ends are: the band starts at its first moved-from row and the arrow ends at the moved-to rows, each on its own box's edge.
const nums = d => d.match(/-?[\d.]+/g).map(Number), near = (x, a, b, tol) => Math.abs(x - a) <= tol || Math.abs(x - b) <= tol;
const checkRibbons = node => [...document.querySelectorAll("path.ribbon")].filter(p => p.closest(".diffset").offsetParent).forEach(p => {
  const o = p.closest(".diffset").getBoundingClientRect(), [fa, fz, ta, tz] = p.dataset.rows.split(",").map($), fb = fa.closest(".file").getBoundingClientRect(), tb = ta.closest(".file").getBoundingClientRect();
  const [sx, sy] = nums(p.getAttribute("d")), arrow = nums(p.nextElementSibling.getAttribute("d")), [ex, ey] = arrow.slice(-2);
  const row = (a, z) => [a.getBoundingClientRect().top, z.getBoundingClientRect().bottom];
  const [f0, f1] = row(fa, fz), [t0, t1] = row(ta, tz), y = v => v + o.top, x = v => v + o.left;
  const edge = (v, b, tol) => Math.abs(v - b.left) <= tol ? "left" : Math.abs(v - b.right) <= tol ? "right" : null;
  ribbons.push({ gradient: checkGradient(p), node, diffset: p.closest(".diffset").id, edges: [edge(x(sx), fb, 3), edge(x(ex), tb, 8)], east: fb.right <= tb.left, from: near(x(sx), fb.left, fb.right, 3) && y(sy) >= f0 - 2 && y(sy) <= f1 + 2,
    to: near(x(ex), tb.left, tb.right, 8) && y(ey) >= t0 - 2 && y(ey) <= t1 + 2, sameRow: Math.abs(fb.top - tb.top) < 1, beside: fb.right <= tb.left || tb.right <= fb.left });
});
const boxes = ["A1", "A2", "B1", "C1"].flatMap(id => {
  const node = pick(id).getBoundingClientRect(); margins.push(node.left, vw - node.right);
  document.querySelectorAll("details").forEach(d => d.open = true);
  document.querySelectorAll('pre.gap[aria-expanded="false"]').forEach(g => g.click());  // each click redraws every visible ribbon
  checkRibbons(id); docScrolls.push(document.documentElement.scrollWidth);
  return measureBoxes();
});
const layout = { vw, docScroll: Math.max(...docScrolls), margins, boxes, ribbons };
pick("A1");
const pre = document.createElement("pre"); pre.id = "probe"; pre.hidden = true; pre.textContent = JSON.stringify({ log, html, out, colours, reveal, generated, words, movedWords, syntax, layout }); document.body.append(pre);
