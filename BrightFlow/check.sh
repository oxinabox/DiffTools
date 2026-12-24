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
if (moves.length !== 1 || moves[0].len !== 12 || moves[0].dest !== "src/fixtures.jl") throw new Error("move not found: " + JSON.stringify(moves));
// draw() with n moves in one column, on stand-in boxes 44px from the left: the lane and line width of each side arrow
const lanes = n => {
  const box = { left: 44, right: 800, top: 0, bottom: 20 }, svg = { setAttribute() {} }, el = { getBoundingClientRect: () => box, closest: () => el };
  const sec = { id: "s", scrollHeight: 100, querySelector: () => svg, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800 }) };
  const P = [{ id: "s", moves: Array.from({ length: n }, () => ({ ids: ["a", "b", "c", "d"] })) }];
  new Function("document", "getComputedStyle", "P", main.slice(main.indexOf("const draw="), main.indexOf("const ro=")) + "draw()")(
    { querySelector: () => sec, getElementById: () => el }, () => ({ getPropertyValue: () => "" }), P);
  return [...svg.innerHTML.matchAll(/ (\S+) \S+S.*?stroke-width="(.*?)"/g)].map(m => [+m[1], +m[2]]);
};
if (JSON.stringify(lanes(3)) !== "[[8,6],[20,6],[32,6]]") throw new Error("three side arrows moved: " + JSON.stringify(lanes(3)));
for (const n of [4, 6, 9]) {
  const l = lanes(n), apart = l.slice(1).map(([x], i) => x - l[i][0] - l[i][1]);
  if (l.length !== n || l[0][0] < 8 || l.at(-1)[0] > 32 || !apart.every(gap => gap > 0)) throw new Error(`${n} side arrows overlap or leave their strip: ` + JSON.stringify(l));
}
console.log("BrightFlow check ok");
JS
rm "$out"
