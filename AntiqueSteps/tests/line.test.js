const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
const { markWords, code, esc, short } = load(["markWords", "code", "esc", "short"], "AntiqueSteps/js/line.js");

// A2's words.py in the example: blocks of removed then added lines, with an unchanged line between blocks. Each row
// comes out as [sign, text, the changed words]: (a) a tail added, (b) a middle word, (c) equal runs of 3, (d) runs of 2
// and 3 paired by similarity, (e) a rewrite under the 30% guard, (f) markup in the text, a whitespace-only change,
// (g) a line over 400 tokens, then an emoji, which is one token.
const big = "big = [" + "1, ".repeat(150);
const blocks = [
  [["tail = 1.28"], ["tail = 1.28,  # mmol/L"]],
  [['colour = "red kryptonite glow"'], ['colour = "green kryptonite glow"']],
  [["alpha = 1", "beta = 2", "gamma = 3"], ["alpha = 10", "beta = 20", "gamma = 30"]],
  [["def unobtainium_hum(level):", "    return level / 4.0"], ["def unobtainium_hum(level, scale):", "    # a new comment line", "    return level / scale"]],
  [["speed = fast(kryptonite)"], ["return [x for x in unobtainium_list if x.glows]"]],
  [['label = "<b>&amp; old</b>"'], ['label = "<b>&amp; new</b>"']],
  [["x = 1"], ["x  = 1"]],
  [[big + "0]"], [big + "1]"]],
  [['emoji = "😁"'], ['emoji = "😂"']]];
const expected = [["-", "tail = 1.28", []], ["+", "tail = 1.28,  # mmol/L", [",  # mmol/L"]],
  ["-", 'colour = "red kryptonite glow"', ["red"]], ["+", 'colour = "green kryptonite glow"', ["green"]],
  ["-", "alpha = 1", ["1"]], ["-", "beta = 2", ["2"]], ["-", "gamma = 3", ["3"]],
  ["+", "alpha = 10", ["10"]], ["+", "beta = 20", ["20"]], ["+", "gamma = 30", ["30"]],
  ["-", "def unobtainium_hum(level):", []], ["-", "    return level / 4.0", ["4.0"]],
  ["+", "def unobtainium_hum(level, scale):", [", scale"]], ["+", "    # a new comment line", []], ["+", "    return level / scale", ["scale"]],
  ["-", "speed = fast(kryptonite)", []], ["+", "return [x for x in unobtainium_list if x.glows]", []],
  ["-", 'label = "<b>&amp; old</b>"', ["old"]], ["+", 'label = "<b>&amp; new</b>"', ["new"]],
  ["-", "x = 1", [" "]], ["+", "x  = 1", ["  "]], ["-", big + "0]", []], ["+", big + "1]", []],
  ["-", 'emoji = "😁"', ["😁"]], ["+", 'emoji = "😂"', ["😂"]]];

test("markWords: the changed words of the example's 25 changed rows are exactly the expected spans", () => {
  const rows = [];
  for (const [del, add] of blocks) rows.push({ k: " ", t: "same" }, ...del.map(t => ({ k: "-", t })), ...add.map(t => ({ k: "+", t })));
  markWords({ rows });
  const got = rows.filter(r => r.k !== " ").map(r => [r.k, r.t, (r.w ?? []).map(([a, b]) => r.t.slice(a, b))]);
  assert.deepEqual(got, expected);
});

test("markWords: moved rows are left out of the pairing", () => {
  const rows = [{ k: "-", t: "a = 1", mv: 1 }, { k: "+", t: "a = 2", mv: 1 }];
  markWords({ rows });
  assert.equal(rows[0].w, undefined);
  assert.equal(rows[1].w, undefined);
});

test("code: syntax runs and changed-word marks, marks wrapping the syntax spans inside them", () => {
  assert.equal(code("ab<", "k2.1", [[1, 3]]), '<span class="t-k">a</span><span class="w"><span class="t-k">b</span>&lt;</span>');
  assert.equal(code("ab<", "k2.1"), '<span class="t-k">ab</span>&lt;');
});

test("code: runs that do not add up to the line are ignored, so the line is plain", () => {
  assert.equal(code("abc", "k2"), "abc");
  assert.equal(code("abc", "k5"), "abc");
  assert.equal(code("a&c", null), "a&amp;c");
  assert.equal(code("a\rb", "k2.1", [[1, 3]]), '<span class="t-k">a</span><span class="w"><span class="t-k">␍</span>b</span>', "a CR is seen, and does not break the line");
});

test("esc and short", () => {
  assert.equal(esc(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(short("0123456789abc"), "012345678");
});
