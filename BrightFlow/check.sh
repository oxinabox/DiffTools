#!/usr/bin/env bash
# Self-check: builds both examples and checks the page script parses, the two-proposal example's move is found, and the
# one-proposal example gets no tab row, nothing hidden, and its note's title and second paragraph. Then odd diffs: every
# line of theirs is whole on the page, or the build refuses them. Needs node.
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
JS
rm "$out"

fail() { echo "BrightFlow check failed: $*" >&2; exit 1; }

# Odd diffs, in place of the one-proposal example's.
odd=$(mktemp -d)
cp example/review.json "$odd"
odd_diff() { # LINES (printf's escapes): a diff that adds them to a.txt
    printf 'diff --git a/a.txt b/a.txt\nindex 1..2 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1,20 @@\n one\n'"$1"'+last\n' >"$odd/simple.diff"
}
# What would end the diff's script block early, or keep it open to the end of the page. HTML ignores case and lines here.
for lines in '+</script>\n' '+</SCRIPT><img src=x>\n' '+<!-- <script\n' '+<!-- <!-- -- > <SCRIPT>\n' '+--> <!--\n+glow\n+<Script src=x>\n'; do
    odd_diff "$lines"
    python3 build.py "$odd/review.json" "$odd/no.html" 2>"$odd/err" && fail "built a page from a diff that breaks it: $lines"
    grep -q "UnembeddableDiffError: .*simple.diff contains '<.*cannot be embedded" "$odd/err" || fail "no clear error for $lines: $(tail -1 "$odd/err")"
done
# CRLF line ends: the same page as with LF.
for end in '' '\r'; do
    sed "/^[-+ ]/s/\$/$end/" example/simple.diff >"$odd/simple.diff"
    python3 build.py "$odd/review.json" "$odd/ends$end.html"
done
grep -q $'\r' "$odd/simple.diff" || fail "the CRLF diff has no CR"
cmp "$odd/ends.html" "$odd/ends\r.html" || fail "a CRLF diff makes another page than the same diff with LF"
# A lone CR (code after it, forged rows, a forged file), a byte that is not UTF-8, and tags that are harmless as they stand.
odd_diff '+# only a comment\rimport evil; evil.run()\n+glow\r+invented\r-never there\n+glow\rdiff --git a/real.png b/real.png\rindex 0..1\rBinary files /dev/null and b/real.png differ\n+caf\351\n+<!-- <script src=a> -->\n+<script src=b>\n+</scr\ript>\n+<!-->\n+<script src=c>\n+<!--\n'
python3 build.py "$odd/review.json" "$odd/odd.html" || fail "a diff with odd characters does not build"

# One proposal: the page is built by script, so these need a real browser.
one=$(mktemp --suffix=.html)
python3 build.py example/review.json "$one"
if command -v "${CHROMIUM:-chromium}" >/dev/null; then
    dom=$(mktemp)
    "${CHROMIUM:-chromium}" --headless --disable-gpu --dump-dom "file://$one" 2>/dev/null >"$dom"
    grep -q 'id="kids"' "$dom" && fail "one proposal still draws a tab row"
    section=$(grep -o '<section id="review"[^>]*>' "$dom") || fail "the one proposal has no section"
    case "$section" in *hidden*) fail "the only proposal is hidden: $section";; esac
    grep -q 'Does it need to exist' "$dom" || fail "the note's title is missing"
    grep -q 'nothing else imports either one' "$dom" || fail "the note's second paragraph is missing"
    grep -q 'Snip:' "$dom" && fail "a titled note still shows the proposer's name"
    "${CHROMIUM:-chromium}" --headless --disable-gpu --dump-dom "file://$odd/odd.html" 2>/dev/null >"$dom"
    node - "$dom" <<'JS' || fail "the lines of a diff with odd characters are not on the page as they are"
const page = require("fs").readFileSync(process.argv[2], "utf8"), dom = page.slice(0, page.lastIndexOf("<script>")); // without the page's own script, a template of the same rows
const text = s => s.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const files = [...dom.matchAll(/<div class="file"><h3>(.*?)<em>/g)].map(m => m[1]);
const rows = [...dom.matchAll(/<div class="row[^>]*>.*?<span class="s">(.*?)<\/span><pre>([^]*?)<\/pre>/g)].map(m => m[1] + text(m[2]));
require("assert").deepEqual([files, rows], [["a.txt"], ["@@ -1 +1,20 @@", "one", "+# only a comment␍import evil; evil.run()", "+glow␍+invented␍-never there",
  "+glow␍diff --git a/real.png b/real.png␍index 0..1␍Binary files /dev/null and b/real.png differ", "+caf\ufffd",
  "+<!-- <script src=a> -->", "+<script src=b>", "+</scr␍ipt>", "+<!-->", "+<script src=c>", "+<!--", "+last"]]);
JS
    rm "$dom"
else
    echo "BrightFlow check: one-proposal checks skipped (no ${CHROMIUM:-chromium})"
fi
rm -r "$one" "$odd"
echo "BrightFlow check ok"
