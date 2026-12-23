const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");

// The files the unit tests load must stay free of the page: no build data (D), view state (S), DOM or URL.
for (const file of ["line.js", "files.js", "stack.js", "verdict.js", "mark.js"])
  test(`${file} is pure: it names no D, S, document, location or window`, () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "js", file), "utf8").replace(/\/\/.*$/gm, "");
    assert.deepEqual(src.match(/\b(D|S|document|location|window)\b/g), null);
  });
