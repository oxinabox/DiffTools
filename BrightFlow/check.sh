#!/usr/bin/env bash
# Self-check: builds the example and checks the page script parses and the example's move is found. Needs node.
set -euo pipefail
cd "$(dirname "$0")"
out=$(mktemp --suffix=.html)
python3 build.py example/proposals.json "$out"
node - "$out" <<'JS'
const fs = require("fs"), h = fs.readFileSync(process.argv[2], "utf8");
const main = h.slice(h.lastIndexOf("<script>") + 8, h.lastIndexOf("</script>"));
new Function(main);
const fns = main.slice(main.indexOf("const parse="), main.indexOf("const cls="));
const { parse, findMoves } = new Function(fns + "return {parse, findMoves}")();
const diff = h.match(/id="diff-move">([\s\S]*?)<\/script>/)[1];
const moves = findMoves(parse(diff));
if (moves.length !== 1 || moves[0].len !== 13 || moves[0].dest !== "src/fixtures.jl") throw new Error("move not found: " + JSON.stringify(moves));
console.log("BrightFlow check ok");
JS
rm "$out"
