const test = require("node:test"), assert = require("node:assert/strict"), { load } = require("./load.js");
const { parse, picture } = load(["parse", "picture"], "shared/diff.js", "AntiqueSteps/js/line.js", "AntiqueSteps/js/files.js", "AntiqueSteps/js/render.js");

test("picture: the labels say what happened to the file, and name the old one", () => {
  globalThis.D = { pictures: { a: { src: "img/a.png", w: 4, h: 3, size: 70 }, b: { src: "img/b.png", w: 5, h: 3, size: 80 } } };
  const labels = (both, ...head) => { const html = picture(parse(["diff --git a/<old>.png b/new.png", ...head].join("\n"))[0], both);
    return [...html.matchAll(/<figcaption>(.*?) · .*?alt="(.*?)"/g)].map(m => m.slice(1)); };
  const renamed = ["similarity index 100%", "rename from <old>.png", "rename to new.png"], copied = ["similarity index 100%", "copy from <old>.png", "copy to new.png"];
  assert.deepEqual(labels(["a", "b"], "index a..b 100644"), [["Before", "new.png, before"], ["After", "new.png, after"]]);
  assert.deepEqual(labels(["a", "a"], ...renamed), [["Renamed from &lt;old&gt;.png, content unchanged", "new.png"]]);
  assert.deepEqual(labels(["a", "a"], "old mode 100644", "new mode 100755", ...renamed), [["Renamed from &lt;old&gt;.png, mode changed from 100644 to 100755, content unchanged", "new.png"]]);
  assert.deepEqual(labels(["a", "a"], ...copied), [["Copied from &lt;old&gt;.png, content unchanged", "new.png"]]);
  for (const from of [renamed, copied]) assert.deepEqual(labels(["a", "b"], ...from, "index a..b 100644"), [["Before, &lt;old&gt;.png", "&lt;old&gt;.png, before"], ["After, new.png", "new.png, after"]]);
});
