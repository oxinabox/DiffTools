const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
// render.js only reads the page's data when it draws
globalThis.D = { syntax: {}, blobs: {}, lines: [] }; globalThis.ORIGINAL_ORDER = false;
const { diffset } = load(["diffset"], "shared/diff.js", "AntiqueSteps/js/line.js", "AntiqueSteps/js/cards.js", "AntiqueSteps/js/files.js", "AntiqueSteps/js/render.js");

const LINES = Array.from({ length: 8 }, (_, i) => `const kryptonite${i} = weigh(${i});`);
// 8 lines leave a.js and arrive in b.js, indented, with two new lines in the middle: 8 lines moved, 10 rows on the new side
const NEW = ["class Lab {", ...LINES.slice(0, 4).map(l => "  " + l), "  // checked twice", "  // and by hand", ...LINES.slice(4).map(l => "  " + l), "}"];
const DIFF = ["diff --git a/a.js b/a.js", "index 1..2 100644", "--- a/a.js", "+++ b/a.js", "@@ -1,9 +1 @@", " keep", ...LINES.map(l => "-" + l),
  "diff --git a/b.js b/b.js", "new file mode 100644", "index 0..3", "--- /dev/null", "+++ b/b.js", `@@ -0,0 +1,${NEW.length} @@`, ...NEW.map(l => "+" + l)].join("\n") + "\n";
const tagsOf = generated => { const html = diffset("X", DIFF, [], {}, generated, {}, { "a.js": 40, "b.js": 40 }, { node: "X", tip: "t" }).split('<div class="file"').slice(1);
  return Object.fromEntries(html.map(box => [box.match(/<h4>(.*?)</)[1], { tags: [...box.matchAll(/<span class="tag">(.*?)<\/span><div class="row [^"]*" id="(.*?)"/g)].map(m => [m[1], m[2]]), inside: / 1 move inside/.test(box), marked: /class="row m/.test(box) }])); };

test("an indented move with an edit in it, into or out of a folded generated file, is counted once and named in its box, on its first row, as an unfolded one is", () => {
  const out = ["⇢ 8 lines move to b.js, indented more", "X-f0-r2"], inn = ["⇢ 8 lines arrive from a.js, indented more", "X-f1-r2"];
  assert.deepEqual(tagsOf([]), { "a.js": { tags: [out], inside: false, marked: true }, "b.js": { tags: [inn], inside: false, marked: true } });
  assert.deepEqual(tagsOf(["b.js"]), { "a.js": { tags: [], inside: false, marked: false }, "b.js": { tags: [inn], inside: true, marked: false } });
  assert.deepEqual(tagsOf(["a.js"]), { "a.js": { tags: [out], inside: true, marked: false }, "b.js": { tags: [], inside: false, marked: false } });
});
