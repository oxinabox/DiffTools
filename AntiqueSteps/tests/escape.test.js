const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("./load.js");
const { html, markup, card, composerHtml } = load(["html", "markup", "card", "composerHtml"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/cards.js");
const src = f => fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
const EVIL = `</script><img src=x onerror=window.__pwn=1>"><svg onload=window.__pwn=2>'&`;

test("html``: every interpolated value is escaped; only another html`` result is markup", () => {
  assert.equal(markup(html`<p title="${EVIL}">${EVIL}</p>`), `<p title="&lt;/script&gt;&lt;img src=x onerror=window.__pwn=1&gt;&quot;&gt;&lt;svg onload=window.__pwn=2&gt;&#39;&amp;">&lt;/script&gt;&lt;img src=x onerror=window.__pwn=1&gt;&quot;&gt;&lt;svg onload=window.__pwn=2&gt;&#39;&amp;</p>`);
  assert.equal(markup(html`<b>${html`<i>${"<x>"}</i>`}</b>`), "<b><i>&lt;x&gt;</i></b>");
  assert.equal(markup(html`<ul>${["<a>", html`<li>${"<b>"}</li>`]}</ul>`), "<ul>&lt;a&gt;<li>&lt;b&gt;</li></ul>");
  assert.equal(markup(html`${12}${null}${undefined}${""}`), "12nullundefined");
  assert.equal(markup(html`<p>${{ toString: () => "<x>" }}</p>`), "<p>&lt;x&gt;</p>", "an object's text is escaped, not trusted");
});

test("markup() refuses anything that is not html`` output, so a plain string cannot be put in the page", () => {
  for (const bad of ["<img>", { s: "<img>" }, { __safe: "<img>" }, null, 5]) assert.throws(() => markup(bad), /not html/);
});

test("comments.js: text reaches the page as markup in one place only, and never by its own escaping", () => {
  const c = src("comments.js");
  assert.equal((c.match(/innerHTML|outerHTML|document\.write|createContextualFragment|srcdoc/g) || []).length, 0, "no innerHTML in comments.js");
  assert.equal((c.match(/insertAdjacentHTML/g) || []).length, 1, "one insertAdjacentHTML, in put()");
  assert.match(c, /insertAdjacentHTML\(where, ?markup\(/, "and it takes html`` output only");
  assert.equal((c.match(/\besc\(/g) || []).length, 0, "no hand escaping to forget: html`` does it for every value");
  const k = src("cards.js");
  assert.equal((k.match(/innerHTML|insertAdjacentHTML|\besc\(/g) || []).length, 0, "cards.js only builds html`` values");
});

test("verdicts.js and verdict.js put text in the page only as textContent: no markup, no hand escaping (an author or a tip is whatever the database holds)", () => {
  for (const f of ["verdicts.js", "verdict.js"]) assert.equal((src(f).match(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|srcdoc|\besc\(|\bmarkup\(/g) || []).length, 0, f);
});

test("render.js, the build data's renderer, never reads what the database gave the page", () => {
  assert.doesNotMatch(src("render.js"), /S\.(drafts|subs|compose|err)|\bDB\b|openDb|unsent/);
});

test("a card and the composer made of hostile data in every field hold no element but their own (also side and line, which the db layer already refuses)", () => {
  const evil = { id: EVIL, node: EVIL, commit: EVIL, tip: EVIL, path: EVIL, side: EVIL, line: EVIL, text: EVIL, key: EVIL, body: EVIL, author: EVIL, at: EVIL };
  const kinds = ["node", "file", "commit"].flatMap(scope => (scope === "commit" ? [{}] : [{}, { commit: null }]).map(o => ({ ...evil, scope, subject: EVIL, older: EVIL, now: EVIL, outdated: true, ...o })));
  for (const c of [...kinds, ...kinds.map(k => ({ ...k, draft: true, gone: true, outdated: false })), { ...evil, kind: "verdict", verdict: EVIL, blocking: EVIL }, { ...evil, draft: true, outdated: true }, { ...evil, outdated: true }, { ...evil, draft: true }, evil, { ...evil, edit: EVIL }]) {
    for (const out of [markup(card(c, "me")), markup(card(c, EVIL)), markup(composerHtml(c))]) {
      // every tag is one of ours, with only our attributes, whatever the values hold
      const tags = [...out.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>/gi)];
      assert.equal(tags.map(t => t[0].length).reduce((n, x) => n + x, 0) + out.replace(/<[^>]*>/g, "").length, out.length, "nothing but tags and text");
      for (const [, , name, attrs] of tags) {
        assert.ok(["div", "b", "blockquote", "code", "p", "button", "form", "textarea", "h3"].includes(name), "tag " + name);
        for (const [, attr] of attrs.replace(/"[^"]*"/g, '""').matchAll(/\s([\w-]+)=/g)) assert.ok(["class", "data-id", "aria-label", "rows", "maxlength", "type"].includes(attr), "attribute " + attr);
      }
    }
  }
  assert.match(markup(card({ id: "1", body: "hi", author: "u2", path: "p", side: "new", line: 3, text: "t", outdated: true }, "me")), /<code>p:3 \(new\)<\/code>/);
});

test("the button of a whole file or commit: the path is text, in its name and in its data", () => {
  const { wide, esc } = load(["wide", "esc"], ...["line", "render"].map(f => `AntiqueSteps/js/${f}.js`)), path = `a"b'<i>&.py`;
  for (const at of [{ node: "A1" }, { node: "A1", commit: "c".repeat(40) }]) { const h = wide("x", at, path); assert.equal(h.match(/data-path="([^"]*)"/)[1], esc(path)); assert.ok(h.match(/aria-label="([^"]*)"/)[1].startsWith("Comment on file " + esc(path))); assert.deepEqual(h.match(/<[^>]*>/g).length, 4); }
});
