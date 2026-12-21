// Test helper: load(names, ...files) joins the repo-relative JS files and returns the named top-level functions.
// Only pure files may be loaded: they must not touch document, location or the page's data.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");

exports.load = (names, ...files) => {
  const src = files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  // new Function, not vm: arrays and objects built in a new vm context fail assert.deepStrictEqual's prototype check
  return new Function(`${src}\n;return {${names.join(",")}}`)();
};
