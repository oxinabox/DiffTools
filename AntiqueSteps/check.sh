#!/usr/bin/env bash
# Self-check: builds the example stack in a temp dir, renders it in headless Chromium, and checks the nodes,
# commit groups, red/green rows, the move ribbons and their greedy file order, click-to-toggle on the diagram,
# hidden lines, pending steps, and that 120-character lines fit at 1366px and 1920px wide.
# Needs git, python3 and chromium ($CHROMIUM).
set -euo pipefail
cd "$(dirname "$0")"
# fixture commits must not depend on the machine's git config
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
example/make_repo.sh "$tmp/repo" >/dev/null
cp example/stack.json example/notes.json "$tmp"
# The repo asks for an external diff and a textconv driver on every file; the build must run neither.
printf '#!/bin/sh\ntouch "%s/driver-ran"\ncat "$1" 2>/dev/null\nexit 0\n' "$tmp" >"$tmp/driver.sh" && chmod +x "$tmp/driver.sh"
git -C "$tmp/repo" config diff.external "$tmp/driver.sh" && git -C "$tmp/repo" config diff.conv.textconv "$tmp/driver.sh"
# Attributes outside the commits must not count: this clone's info/attributes marks every file generated, and the
# global config's attributes file marks every .py file generated; only the committed .gitattributes may decide.
printf '* diff=conv\n* linguist-generated\n' >"$tmp/repo/.git/info/attributes"
echo '*.py linguist-generated' >"$tmp/global-attributes" && printf '[core]\n\tattributesFile = %s\n' "$tmp/global-attributes" >"$tmp/global-config"
GIT_CONFIG_GLOBAL="$tmp/global-config" GIT_EXTERNAL_DIFF="$tmp/driver.sh" python3 build.py "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json" --nodes A1,A2,C1
python3 - "$tmp/index.html" <<'PY'
import json, re, sys
data = json.loads(re.search(r'id="data">(.*?)</script>', open(sys.argv[1]).read(), re.S).group(1))
got = {n["id"]: n["generated"] for n in data["nodes"] if not n["pending"]}
assert got == {"A1": [], "A2": [], "B1": ["gen/zz.go", "pixi.lock", "tables.gen.txt"], "C1": ["gen/zz.go", "tables.gen.txt"]}, \
    f"AntiqueSteps check failed: only the committed .gitattributes and Linguist's rules decide what is generated: {got}"
PY
[ ! -e "$tmp/driver-ran" ] || { echo "AntiqueSteps check failed: the build ran the repo's external diff or textconv driver" >&2; exit 1; }

# A SHA-256 repo: its committed .gitattributes marks out.txt generated, and its commit ids are 64 hex digits.
if git init -q --object-format=sha256 -b main "$tmp/sha256" 2>/dev/null; then
    echo 'out.txt linguist-generated' >"$tmp/sha256/.gitattributes" && echo kryptonite >"$tmp/sha256/out.txt" && echo kryptonite >"$tmp/sha256/in.txt"
    git -C "$tmp/sha256" add -A && git -C "$tmp/sha256" commit -qm base && git -C "$tmp/sha256" checkout -qb h
    echo unobtainium >"$tmp/sha256/out.txt" && echo unobtainium >"$tmp/sha256/in.txt" && git -C "$tmp/sha256" commit -qam change
    echo '{"repo": "sha256", "main": "main", "nodes": [{"id": "H", "branch": "h"}]}' >"$tmp/sha256.json"
    python3 build.py "$tmp/sha256.json" "$tmp/sha256.html"
    python3 - "$tmp/sha256.html" <<'PY'
import json, re, sys
h = json.loads(re.search(r'id="data">(.*?)</script>', open(sys.argv[1]).read(), re.S).group(1))["nodes"][0]
got = [h["generated"], list(h["files"]), h["commits"][0]["generated"], len(h["tip"])]
assert got == [["out.txt"], ["in.txt"], ["out.txt"], 64], f"AntiqueSteps check failed: SHA-256 repo's generated files: {got}"
PY
else
    echo "AntiqueSteps check: SKIPPED the SHA-256 case, as this git cannot make SHA-256 repos" >&2
fi

# Three parents: X, Y and Z each add a file; M is their octopus merge, so its tree is the merge of the three and its
# whole diff against that merge is empty.
git -C "$tmp" init -q -b main octopus && git -C "$tmp/octopus" commit -q --allow-empty -m base
for b in x y z; do git -C "$tmp/octopus" checkout -q -b $b main && echo $b >"$tmp/octopus/$b.txt" && git -C "$tmp/octopus" add -A && git -C "$tmp/octopus" commit -qm $b; done
git -C "$tmp/octopus" checkout -q -b m x && git -C "$tmp/octopus" merge -q y z -m octopus >/dev/null
echo '{"repo": "octopus", "main": "main", "nodes": [{"id": "X", "branch": "x"}, {"id": "Y", "branch": "y"}, {"id": "Z", "branch": "z"},
  {"id": "M", "branch": "m", "parents": ["X", "Y", "Z"]}]}' >"$tmp/octopus.json"
python3 build.py "$tmp/octopus.json" "$tmp/octopus.html"
python3 - "$tmp/octopus.html" <<'PY'
import json, re, sys
m = json.loads(re.search(r'id="data">(.*?)</script>', open(sys.argv[1]).read(), re.S).group(1))["nodes"][3]
assert m["diff"] == "" and len(m["commits"]) == 1, f"AntiqueSteps check failed: M against the merge of X, Y and Z: {m['diff']!r}"
PY

# R renames tables.gen.txt, unchanged, to tables.out, which only R's .gitattributes marks generated; adds the same
# bytes as same.dyad, highlighted, and as same.kryptonite, an unknown extension, so plain; and renames glow.dyad to
# glow.kryptonite with a line changed, so its removed row is highlighted as Dyad and its added row is plain; and turns
# the symlink link.txt into a regular file that R's .gitattributes marks generated, which keeps its rows; and renames
# old.go, unchanged and generated by its first line, to new.go, which only its text says is generated.
git -C "$tmp" init -q -b main renames && echo '*.gen.txt linguist-generated' >"$tmp/renames/.gitattributes" && echo kryptonite >"$tmp/renames/tables.gen.txt" && ln -s tables.gen.txt "$tmp/renames/link.txt"
printf '%s\n' '// Code generated by foo. DO NOT EDIT.' '' 'package glow' >"$tmp/renames/old.go"
printf '%s\n' '# How brightly kryptonite glows, and in what colour.' 'component Glow' '  # the brightness, from 0 to 10' \
    '  parameter level::Real = 1' '  # the colour, green unless set' '  parameter colour::String = "green"' 'end' >"$tmp/renames/glow.dyad"
git -C "$tmp/renames" add -A && git -C "$tmp/renames" commit -qm base && git -C "$tmp/renames" checkout -qb r && git -C "$tmp/renames" mv tables.gen.txt tables.out
git -C "$tmp/renames" mv old.go new.go && git -C "$tmp/renames" mv glow.dyad glow.kryptonite && sed -i 's/= 1/= 2/' "$tmp/renames/glow.kryptonite"
rm "$tmp/renames/link.txt" && echo unobtainium >"$tmp/renames/link.txt" && printf '%s\n' '*.out linguist-generated' 'link.txt linguist-generated' >"$tmp/renames/.gitattributes" && printf '%s\n' '# glow' 'component Glow' 'end' | tee "$tmp/renames/same.dyad" >"$tmp/renames/same.kryptonite"
git -C "$tmp/renames" add -A && git -C "$tmp/renames" commit -qm rename
echo '{"repo": "renames", "main": "main", "nodes": [{"id": "R", "branch": "r"}]}' >"$tmp/renames.json"
python3 build.py "$tmp/renames.json" "$tmp/renames.html"
"${CHROMIUM:-chromium}" --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$tmp/renames.html" 2>/dev/null >"$tmp/renames-dom.html"
python3 - "$tmp/renames-dom.html" <<'PY'
import json, re, sys
dom = open(sys.argv[1]).read()
r = json.loads(re.search(r'id="data">(.*?)</script>', dom, re.S).group(1))["nodes"][0]
assert sorted(r["generated"]) == sorted(r["commits"][0]["generated"]) == ["link.txt", "new.go", "tables.out"] and "\n+unobtainium\n" in r["diff"], \
    f"AntiqueSteps check failed: a rename into a generated path, and a symlink turned generated file: {r['generated']}"
box = lambda path: re.search(rf'<div class="file"><h4>{path}<[\s\S]*?(?=<div class="file">|$)', dom.split('id="R-all"')[1]).group(0)
classes = {path: sorted(set(re.findall(r'class="t-(.)"', box(path)))) for path in ["same.dyad", "same.kryptonite"]}
assert classes == {"same.dyad": ["c", "k"], "same.kryptonite": []}, f"AntiqueSteps check failed: syntax of the same bytes under two extensions: {classes}"
rows = {sign: sorted(set(re.findall(r'class="t-(.)"', row))) for sign, row in re.findall(r'<div class="row (a|d)"[^>]*>([\s\S]*?)</div>', box("glow.kryptonite"))}
assert rows == {"d": ["b", "k", "n"], "a": []}, f"AntiqueSteps check failed: glow.dyad renamed to glow.kryptonite, syntax of its removed (d) and added (a) rows: {rows}"
PY

# A partial clone with no blobs. Q adds a .gitattributes marking out.txt generated; P then changes out.txt. P comes first,
# so its diffs are built before anything has fetched that .gitattributes (git diff fetches only the changed files and,
# in a bare repo, HEAD's attributes): the build must fetch it rather than read it as missing. Once the remote is gone,
# the build must stop with git's error, not a traceback.
git -C "$tmp" init -q -b main origin && echo kryptonite >"$tmp/origin/out.txt" && git -C "$tmp/origin" add -A && git -C "$tmp/origin" commit -qm base
git -C "$tmp/origin" checkout -qb q && echo 'out.txt linguist-generated' >"$tmp/origin/.gitattributes" && git -C "$tmp/origin" add -A && git -C "$tmp/origin" commit -qm attributes
git -C "$tmp/origin" checkout -qb p && echo unobtainium >"$tmp/origin/out.txt" && git -C "$tmp/origin" commit -qam change
git -C "$tmp/origin" checkout -q main && git -C "$tmp/origin" config uploadpack.allowFilter true
git clone -q --bare --filter=blob:none "file://$tmp/origin" "$tmp/partial.git"
echo '{"repo": "partial.git", "main": "main", "nodes": [{"id": "P", "branch": "p", "parents": ["Q"]}, {"id": "Q", "branch": "q"}]}' >"$tmp/partial.json"
python3 build.py "$tmp/partial.json" "$tmp/partial.html"
python3 - "$tmp/partial.html" <<'PY2'
import json, re, sys
p = json.loads(re.search(r'id="data">(.*?)</script>', open(sys.argv[1]).read(), re.S).group(1))["nodes"][0]
assert p["generated"] == p["commits"][0]["generated"] == ["out.txt"], f"AntiqueSteps check failed: a partial clone's .gitattributes was read as missing: {p['generated']}"
PY2
rm -rf "$tmp/partial.git" && git clone -q --bare --filter=blob:none "file://$tmp/origin" "$tmp/partial.git" && mv "$tmp/origin" "$tmp/origin-gone"
if python3 build.py "$tmp/partial.json" "$tmp/partial.html" 2>"$tmp/partial.err" || grep -q Traceback "$tmp/partial.err" || ! grep -q "failed in" "$tmp/partial.err"; then
    echo "AntiqueSteps check failed: with the remote gone, a partial clone must stop the build with git's error: $(cat "$tmp/partial.err")" >&2; exit 1
fi

# Submodules: S1 adds one and then moves it on a commit, S2 removes it. Their ids are commits in another repo, not blobs,
# so they show as "Subproject commit" rows with nothing to expand.
git -C "$tmp" init -q -b main sub && git -C "$tmp/sub" commit -q --allow-empty -m one && git -C "$tmp/sub" commit -q --allow-empty -m two
git -C "$tmp" init -q -b main subs && git -C "$tmp/subs" commit -q --allow-empty -m start && git -C "$tmp/subs" checkout -qb s1
git -C "$tmp/subs" -c protocol.file.allow=always submodule -q add "$tmp/sub" sub 2>/dev/null
git -C "$tmp/subs/sub" checkout -q HEAD~1 && git -C "$tmp/subs" commit -qam "Add sub"
git -C "$tmp/subs/sub" checkout -q main && git -C "$tmp/subs" commit -qam "Move sub on"
git -C "$tmp/subs" checkout -qb s2 && git -C "$tmp/subs" rm -q sub && git -C "$tmp/subs" commit -qm "Remove sub"
echo '{"repo": "subs", "main": "main", "nodes": [{"id": "S1", "branch": "s1"}, {"id": "S2", "branch": "s2", "parents": ["S1"]}]}' >"$tmp/subs.json"
python3 build.py "$tmp/subs.json" "$tmp/subs.html"
"${CHROMIUM:-chromium}" --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$tmp/subs.html" 2>/dev/null | python3 -c '
import re, sys
boxes = re.findall(r"<div class=\"file\"><h4>sub<em>.*?</div></div>", sys.stdin.read())
rows = [b.count("<pre>Subproject commit ") for b in boxes]
# commits of S1: +1, then -1 +1; whole S1: +1; commit and whole of S2: -1 each
assert rows == [1, 2, 1, 1, 1] and not any("hidden line" in b for b in boxes), f"AntiqueSteps check failed: submodule rows {rows}"'

# Stacks build.py must refuse: a duplicate id, a branch git would read as an option, and a path git quotes.
fails() { # STACK_JSON EXPECTED_MESSAGE [BUILD_OPTIONS...]
    echo "$1" >"$tmp/bad.json"
    if python3 build.py "$tmp/bad.json" "$tmp/bad.html" "${@:3}" 2>"$tmp/bad.err"; then echo "AntiqueSteps check failed: built $1" >&2; exit 1; fi
    grep -qF -- "$2" "$tmp/bad.err" || { echo "AntiqueSteps check failed: expected '$2', got: $(cat "$tmp/bad.err")" >&2; exit 1; }
}
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}]}' "node ids must be unique"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "-x"}]}' "node A1: branch '-x' must not start with '-'"
# C comes first and names P as its parent, so P's branch must be refused before C uses it
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "C", "branch": "feeds-a2", "parents": ["P"]}, {"id": "P", "branch": "-x"}]}' "node P: branch '-x' must not start with '-'"
# a node with a branch has nothing to diff against when its parent is pending; a pending node has nothing to select
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "P"}, {"id": "R", "branch": "feeds-a1", "parents": ["P"]}]}' "node R has a branch but its parents ['P'] are pending"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "P"}, {"id": "R", "branch": "feeds-a1"}]}' "--nodes has unknown or pending ids {'P'}" --nodes P
# a node that is its own ancestor, through another node or directly
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A", "branch": "feeds-a1", "parents": ["B"]}, {"id": "B", "branch": "feeds-a2", "parents": ["A"]}]}' "parents form a cycle: A -> B -> A"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "C", "parents": ["S"]}, {"id": "S", "parents": ["S"]}]}' "parents form a cycle: S -> S"
git -C "$tmp" init -q -b main quoted && git -C "$tmp/quoted" commit -q --allow-empty -m start
git -C "$tmp/quoted" checkout -qb tabbed && printf 'kryptonite\n' >"$tmp/quoted/a"$'\t'"b" && git -C "$tmp/quoted" add -A
git -C "$tmp/quoted" commit -qm tab
fails '{"repo": "quoted", "main": "main", "nodes": [{"id": "Q", "branch": "tabbed"}]}' "node Q: file names git quotes, or that contain ' b/', are not supported"
# Linguist port details: line-count minimums, Ruby's File.extname, whole-character average, jOOQ's case-free extension.
python3 -B - <<'PY'
import linguist
cases = {("x.go", "// Code generated by foo. DO NOT EDIT."): False, ("x.go", "// Code generated by foo. DO NOT EDIT.\n"): True,
         ("x.ts", "// Code generated by protoc-gen-ts_proto. DO NOT EDIT.\n\n\n"): False,
         ("x.ts", "// Code generated by protoc-gen-ts_proto. DO NOT EDIT.\n\n\n\n"): True,
         ("x.h", " /* DO NOT EDIT THIS FILE - it is machine generated */\n#include <jni.h>\n"): True,
         ("dir/.nib", ""): False, ("dir/a.nib", ""): True, ("dir/.go", "// Code generated by foo.\n"): False,
         ("a.js", "x" * 221 + "\n"): False, ("a.js", "x" * 222 + "\n"): True,
         ("A.JAVA", "// This file is generated by jOOQ.\n"): True, ("lib/pkg.generated.mbti", ""): True, ("src/main.py", "x = 1\n"): False}
wrong = {k: v for k, v in cases.items() if linguist.generated(*k) != v}
assert not wrong, f"AntiqueSteps check failed: linguist.py disagrees with Linguist on {wrong}"
PY
# A lexer that raises leaves that one file plain, with a warning naming it, rather than stopping the build.
python3 -B - <<'PY'
import contextlib, io
import build
def broken(self, text):
    raise ValueError("kryptonite")
build.DyadLexer.get_tokens_unprocessed = broken
with contextlib.redirect_stderr(io.StringIO()) as err:
    runs = build.highlight("glow.dyad", "component Glow\n")
assert runs == "" and "glow.dyad" in err.getvalue(), f"AntiqueSteps check failed: a raising lexer: {runs!r} {err.getvalue()!r}"
PY
# Clicks and keys on the diagram's books, run after the page script; it logs each node's state into #probe.
cat >"$tmp/probe.js" <<'JS'
const st = id => { const bk = document.getElementById("book-" + id);
  return { box: document.querySelector(`#catalogue input[value="${id}"]`).checked, hidden: document.getElementById("node-" + id).hidden,
           off: bk.classList.contains("off"), aria: bk.getAttribute("aria-checked"), focus: document.activeElement.id } };
const click = id => document.getElementById("book-" + id).dispatchEvent(new MouseEvent("click", { bubbles: true }));
const key = (id, k) => { const bk = document.getElementById("book-" + id); bk.focus(); bk.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })) };
const log = [];
click("A1"); log.push(st("A1")); click("A1"); log.push(st("A1"));
key("A2", " "); log.push(st("A2")); key("A2", "Enter"); log.push(st("A2"));
const bg = s => getComputedStyle(document.querySelector("#A1-all " + s)).backgroundColor;
const colours = { movedFrom: bg(".row.m.d"), removed: bg(".row.d:not(.m)"), movedTo: bg(".row.m.a"), added: bg(".row.a:not(.m)") };
// Hidden lines: A2's catalogue.py (f0) hides new lines 10-22 above its second hunk header (r10), and 30-31 below.
const $ = id => document.getElementById(id);
const head = $("A2-all-f0-r10").querySelector("pre.gap"), gap = $("A2-all-f0-g10");
const own = () => [...document.querySelectorAll("#A2-all .row")].filter(r => !r.closest(".gaprows")).map(r => r.id);
const shown = () => ({ hidden: gap.hidden, visible: $("A2-all").innerText.includes("entry_12"), expanded: head.getAttribute("aria-expanded"), focus: document.activeElement === head });
const press = k => { head.focus(); head.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); return shown() };
const reveal = { label: head.textContent, load: shown() }, ownBefore = own();
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.opened = shown();
reveal.rows = [...gap.querySelectorAll(".row")].map(r => [...[...r.children].slice(0, 4).map(c => c.textContent), r.id]);
reveal.ownSame = JSON.stringify(own()) === JSON.stringify(ownBefore) && ownBefore.length > 0;
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.closed = shown();
reveal.enter = press("Enter"); reveal.space = press(" ");
reveal.below = { hidden: $("A2-all-f0-g30").hidden, note: $("A2-all-f0-g30").textContent.includes("opens the lines hidden") };
// A1's lib/alpha.py (f1) hides lines above the code that moves; showing them moves the code, so the ribbon must follow.
const ribbonOnRow = () => { const box = $("A1-all").getBoundingClientRect(), y = $("A1-all-f1-r0").closest(".file").querySelector(".row.m.d").getBoundingClientRect().top - box.top;
  return { y, onRow: [...document.querySelectorAll("#A1-all path.ribbon")].some(p => Math.abs(+p.getAttribute("d").match(/^M[\d.]+ ([\d.]+)/)[1] - y) < 1) } };
reveal.ribbonBefore = ribbonOnRow();
$("A1-all-f1-r0").querySelector("pre.gap").dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.ribbonAfter = ribbonOnRow();
// B1's tables.gen.txt is generated: folded at load, and its button shows and hides its rows.
const genBox = [...document.querySelectorAll("#B1-all .file")].find(f => f.querySelector("h4").firstChild.textContent === "tables.gen.txt");
const genButton = genBox.querySelector("button.show-gen"), genCode = genBox.querySelector(".code");
const genState = () => ({ hidden: genCode.hidden, expanded: genButton.getAttribute("aria-expanded"), label: genButton.textContent });
const generated = { load: genState() };
genButton.click(); generated.opened = genState(); generated.rows = [...genCode.querySelectorAll(".row pre")].map(p => p.textContent);
genButton.click(); generated.closed = genState();
// A2's words.py: each changed row's code text, and its changed-word spans with their backgrounds.
const wordsBox = [...document.querySelectorAll("#A2-all .file")].find(f => f.querySelector("h4").firstChild.textContent === "words.py");
const words = [...wordsBox.querySelectorAll(".row.a, .row.d")].map(r => { const p = r.querySelector("pre"), css = e => getComputedStyle(e);
  return { id: r.id, sign: r.className.slice(-1), text: p.textContent, pre: css(p).backgroundColor, others: [...p.querySelectorAll(":not(span.w)")].filter(e => css(e).backgroundColor !== "rgba(0, 0, 0, 0)").length,
           wSyntax: p.querySelectorAll("span.w > span[class^=t-]").length,
           lone: [...p.querySelectorAll("*")].concat(p).some(e => [...e.childNodes].some(t => t.nodeType === 3 && /\p{Cs}/u.test(t.data))),
           spans: [...p.querySelectorAll("span.w")].map(s => [s.textContent, css(s).backgroundColor, css(s).textDecorationLine]) } });
const movedWords = document.querySelectorAll(".row.m .w").length;
// Syntax classes of A2's zeta.jl, zeta.dyad and zz.kryptonite rows, hidden ones included: [id, sign, text, runs], where runs is the
// class letter of each character's nearest t-* span ('.' if none), run-length coded, e.g. "k8.14c26".
const syntax = [...document.querySelectorAll("#A2-all .file")].filter(f => ["zeta.jl", "zeta.dyad", "zz.kryptonite"].includes(f.querySelector("h4").firstChild.textContent))
  .flatMap(f => [...f.querySelectorAll(".row")].filter(r => !r.classList.contains("h")).map(r => { const p = r.querySelector("pre");
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) texts.push(walk.currentNode);
    const letters = texts.map(t => (t.parentElement.closest("pre [class^=t-]")?.className.slice(2) ?? ".").repeat(t.data.length)).join("");
    return [r.id, r.className.slice(-1), p.textContent, letters.replace(/(.)\1*/g, m => m[0] + m.length)] }));
// Layout, with every commit diff and every hidden line shown: does each box fit its lines, do rows span the box's
// scrollable width, and are the line numbers and the start of the code in view at scrollLeft 0?
document.querySelectorAll("details").forEach(d => d.open = true);
document.querySelectorAll('pre.gap[aria-expanded="false"]').forEach(g => g.click());
const vw = document.documentElement.clientWidth, node = $("node-A1").getBoundingClientRect();
const boxes = [...document.querySelectorAll(".code")].filter(c => c.offsetParent).map(c => {
  const rows = [...c.querySelectorAll(".row")].filter(r => r.offsetParent), box = c.getBoundingClientRect(), first = rows[0];
  const n = first.querySelector(".n").getBoundingClientRect(), s = first.querySelector(".s").getBoundingClientRect(), code = first.querySelector("pre").getBoundingClientRect();
  return { id: first.id, scrolls: c.scrollWidth > c.clientWidth, full: rows.every(r => r.offsetWidth === c.scrollWidth),
           gutter: n.left >= box.left && n.right <= box.right && code.left >= s.right, longest: Math.max(...rows.map(r => r.querySelector("pre").textContent.length)),
           // each line's text, hunk labels included, fits its cell, and the + button sits right of the cell
           clear: rows.every(r => { const p = r.querySelector("pre"); return p.scrollWidth <= p.clientWidth && r.querySelector("button").getBoundingClientRect().left >= p.getBoundingClientRect().right - .5 }) } });
const layout = { vw, margins: [node.left, vw - node.right], boxes };
const pre = document.createElement("pre"); pre.id = "probe"; pre.textContent = JSON.stringify({ log, colours, reveal, generated, words, movedWords, syntax, layout }); document.body.append(pre);
JS
sed -i 's#</body>#<script src="probe.js"></script></body>#' "$tmp/index.html"
render() { "${CHROMIUM:-chromium}" --headless --disable-gpu --hide-scrollbars --window-size="$1",1000 --virtual-time-budget=5000 --dump-dom "file://$tmp/index.html$2" 2>/dev/null ||
    { echo "AntiqueSteps check failed: Chromium crashed rendering the page at $1px (a lone surrogate in the DOM is one cause)" >&2; exit 1; }; }
render 1366 "" >"$tmp/dom.html"
render 1366 "?order=original" >"$tmp/original.html"
render 1920 "" >"$tmp/wide.html"
render 900 "" >"$tmp/narrow.html"
# A diagram whose edge from P to S skips the columns of Q and R; all its steps are pending, so it reads no repo.
python3 build.py example/skip-stack.json "$tmp/skip.html"
"${CHROMIUM:-chromium}" --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$tmp/skip.html" 2>/dev/null >"$tmp/skip-dom.html"
# Node ids that are also names on every JavaScript object (toString, constructor, hasOwnProperty).
python3 build.py example/proto-stack.json "$tmp/proto.html"
"${CHROMIUM:-chromium}" --headless --disable-gpu --virtual-time-budget=5000 --dump-dom "file://$tmp/proto.html" 2>/dev/null >"$tmp/proto-dom.html"
python3 - "$tmp/dom.html" "$tmp/original.html" "$tmp/wide.html" "$tmp/narrow.html" "$tmp/index.html" "$tmp/skip-dom.html" "$tmp/proto-dom.html" <<'PY'
import html, json, re, sys
dom, original, wide, narrow, built, skip, proto = (open(p).read() for p in sys.argv[1:8])
def section(node):
    return re.search(rf'<section [^>]*id="node-{node}"[\s\S]*?</section>', dom).group(0)
def expect(ok, what):
    if not ok:
        sys.exit(f"AntiqueSteps check failed: {what}")
def probe_of(d):
    return json.loads(html.unescape(re.search(r'<pre id="probe">(.*?)</pre>', d).group(1)))
# 120-character lines fit at 1366 and 1920 in every diff view; narrower, boxes scroll and rows still span them.
for name, d in [("1366", dom), ("1920", wide), ("900", narrow)]:
    L = probe_of(d)["layout"]
    bad = lambda key: [b["id"] for b in L["boxes"] if not b[key]]
    expect(L["boxes"] and not bad("full"), f"at {name}px every row spans its file box's scrollable width: {bad('full')}")
    expect(not bad("gutter"), f"at {name}px line numbers and the start of the code are in view: {bad('gutter')}")
    if name != "900":  # words.py's 450-character line may scroll; it is over the 120 limit
        scrolls = [b["id"] for b in L["boxes"] if b["scrolls"] and b["longest"] <= 120]
        expect(not scrolls, f"at {name}px no file box with lines of 120 characters or fewer scrolls: {scrolls}")
        expect(120 in [b["longest"] for b in L["boxes"]], "the example has 120-character lines")
        covered = [b["id"] for b in L["boxes"] if not b["clear"] and b["longest"] <= 120]
        expect(not covered, f"at {name}px no line or hunk label is cut off or under its + button: {covered}")
    else:
        expect([b for b in L["boxes"] if b["scrolls"]], "at 900px the 120-character lines scroll")
L = probe_of(dom)["layout"]
expect(max(L["margins"]) <= 24, f"at 1366px the side margins are at most 24px: {L['margins']}")
for node in ["A1", "A2", "B1", "C1"]:
    expect(f'id="book-{node}"' in dom, f"diagram has {node}")
expect(re.search(r'class="book [a-z]+ off" id="book-B1"', dom), "unselected B1 is greyed in the diagram")
expect(re.search(r'id="node-B1"[^>]*hidden', dom) and not re.search(r'id="node-A1"[^>]*hidden', dom), "only selected nodes are shown")
for node in ["D", "E"]:
    book = re.search(rf'<g [^>]*id="book-{node}"[^>]*>', dom).group(0)
    expect('class="book pending"' in book and "role=" not in book and "tabindex" not in book, f"pending {node} is a plain pending book: {book}")
    expect(not re.search(rf'id="(node-{node}|c-{node}-|{node}-)', dom), f"pending {node} has no section, commits or diff rows")
# E's state is 'pending': the pending book and catalogue line say it once
bookE = re.search(r'<g [^>]*id="book-E"[\s\S]*?</g>', dom).group(0)
expect(bookE.count('>pending</text>') == 1, f"E's book says pending once: {bookE}")
expect(re.search(r'<span class="state"></span> pending: no branch yet', dom), "E's catalogue line says pending once")
boxes = re.findall(r'<input type="checkbox" value="([^"$]+)"', dom)
expect(boxes == ["A1", "A2", "B1", "C1"], f"only the nodes with branches have tick boxes: {boxes}")
a1, c1 = section("A1"), section("C1")
expect(a1.count('<details id="c-A1-') == 3, "A1 groups its three commits")
expect(c1.count('<details id="c-C1-') == 2, "C1 groups its merge and its own commit, not A2's or B1's")
whole = lambda node: section(node).split(f'id="{node}-all"')[1]
expect("Amounts in mmol" in whole("B1") and "Amounts in mmol" not in whole("C1") and "example.py" in whole("C1"),
       "C1's whole diff is against the merge of A2 and B1, so it leaves out B1's change")
# C1's own commit deletes two generated files (tables.gen.txt by the .gitattributes it also deletes): in that commit's
# and C1's whole diff each is a name
# line with no rows and no button, and their lines are not in the page.
gone = [(d, path, box) for d in ["C1-all", "C1-" + re.search(r'<details id="c-C1-([0-9a-f]{12})"[^>]*><summary>(?:(?!</summary>).)*Add a drain example', c1, re.S).group(1)]
        for path in ["gen/zz.go", "tables.gen.txt"] for box in [next((b for b in re.split(r'(?=<div class="file">)', c1.split(f'id="{d}"')[1].split('<div class="diffset')[0])
                                                                     if b.startswith(f'<div class="file"><h4>{path}<')), "")]]
expect(len(gone) == 4 and all(box.startswith(f'<div class="file"><h4>{path}<em>deleted</em><em>generated</em></h4>') and "row" not in box
                              and "show-gen" not in box for _, path, box in gone), f"C1's deleted generated files are bare name lines: {gone}")
for cls in ['row d"', 'row a"', 'row m d"', 'row m a"']:
    expect(f'class="{cls}' in a1, f"A1 has class {cls}")
expect(len(re.findall(r'class="ribbon" fill="url\(#rg-A1-all-\d\)"', a1)) == 3, "A1's three moves are drawn as ribbons")
expect('style="stop-color:var(--del)"' in a1 and 'style="stop-color:var(--add)"' in a1, "ribbons run from the removed red to the added green")
expect(not re.search(r"8a4dff|c3a2ff|b388ff|purple|--mov", dom, re.I), "no BrightFlow purple")
expect("kryptonite constant moves" in a1 and "named the old location" in a1, "notes attach to their lines")
expect("Notes on lines outside this diff" in section("A2"), "a note off the diff is still shown")
probe = probe_of(dom)
c = probe["colours"]
expect(c["movedFrom"] == c["removed"] != c["movedTo"] == c["added"], f"moved lines use the removed and added colours: {c}")
unticked = {"box": False, "hidden": True, "off": True, "aria": "false"}
ticked = {"box": True, "hidden": False, "off": False, "aria": "true"}
log = probe["log"]
expect([{k: s[k] for k in ticked} for s in log] == [unticked, ticked, unticked, ticked], f"clicking a book, then Space and Enter on it, toggles its node: {log}")
expect(log[2]["focus"] == log[3]["focus"] == "book-A2", "a book keeps focus when toggled")
r = probe["reveal"]
expect(r["label"].endswith("· 13 hidden lines above") and r["load"]["hidden"] and not r["load"]["visible"] and r["load"]["expanded"] == "false", f"hidden lines are hidden at load: {r['load']}")
entry = lambda old: {15: 'banner = "</script><b>not markup</b>"',
                     12: 'entry_12 = "item 12, a line of exactly one hundred and twenty characters, the widest a line may be in this codebase!!!!"'
                     }.get(old, f'entry_{old:02d} = "item {old:02d}"')
expected = [[str(new - 1), str(new), "", entry(new - 1), f"A2-all-f0-x{new}"] for new in range(10, 23)]
expect(r["opened"]["visible"] and r["opened"]["expanded"] == "true" and r["rows"] == expected, f"a click shows new lines 10-22 as old 9-21, in order: {r['opened']} {r['rows']}")
expect(r["ownSame"], "the diff's own row ids do not change when hidden lines show")
expect(not r["closed"]["visible"] and r["closed"]["hidden"], "a second click hides them")
expect(r["enter"]["visible"] and r["enter"]["focus"] and not r["space"]["visible"] and r["space"]["focus"], f"Enter and Space toggle, keeping focus: {r['enter']} {r['space']}")
expect(not r["below"]["hidden"] and r["below"]["note"], "lines below the last hunk with a note in them show at load, with the note")
expect(r["ribbonBefore"]["onRow"] and r["ribbonAfter"]["onRow"] and r["ribbonAfter"]["y"] > r["ribbonBefore"]["y"], f"the ribbon follows its rows when lines above them show: {r['ribbonBefore']} {r['ribbonAfter']}")
# Generated files: by attribute (tables.gen.txt), by name (pixi.lock), by marker (gen/zz.go); keep.gen.txt opts out.
data = json.loads(re.search(r'<script type="application/json" id="data">(.*?)</script>', dom, re.S).group(1))
n = next(n for n in data["nodes"] if n["id"] == "C1")
texts = [n["diff"], next(c["diff"] for c in n["commits"] if c["subject"] == "Add a drain example")]
expect(all("deleted file mode" in t and "tables raw" not in t and "Code generated by foo" not in t for t in texts), "deleted generated files' lines are not in the page")
b1 = next(n for n in data["nodes"] if n["id"] == "B1")
expect(b1["generated"] == ["gen/zz.go", "pixi.lock", "tables.gen.txt"] and "keep.gen.txt" in b1["files"],
       f"B1's generated files, and keep.gen.txt, which .gitattributes opts out: {b1['generated']} {list(b1['files'])}")
expect(not [t for t in data["blobs"].values() if "tables raw" in t or "Code generated by foo" in t], "generated files' text is not embedded")
gb1 = whole("B1")
expect(gb1.count("<em>generated</em>") == 3 and "3 generated files hidden" in section("B1"), "B1 folds its three generated files and says so")
expect("row m" not in gb1 and 'class="ribbon"' not in gb1, "alpha.py's header moving into a generated file is not a move")
expect("&lt;/script&gt;&lt;b&gt;tables raw&lt;/b&gt;" in gb1 and "<b>tables raw</b>" not in dom, "generated lines are escaped")
g = probe["generated"]
expect(g["load"] == {"hidden": True, "expanded": "false", "label": "Show 6 lines of generated diff"} and g["opened"]["label"].startswith("Hide")
       and not g["opened"]["hidden"] and g["opened"]["expanded"] == "true" and g["closed"] == g["load"]
       and g["rows"][-1] == 'banner = "</script><b>tables raw</b>"', f"the button shows and hides a generated file's diff: {g}")
# Changed words in A2's words.py: (a) a tail added, (b) a middle word, (c) equal runs of 3, (d) runs of 2 and 3 paired by
# similarity, (e) a rewrite under the 30% guard, (f) markup in the text, a whitespace-only change, (g) a line over 400 tokens.
big = "big = [" + "1, " * 150
expected = [("d", "tail = 1.28", []), ("a", "tail = 1.28,  # mmol/L", [",  # mmol/L"]),
            ("d", 'colour = "red kryptonite glow"', ["red"]), ("a", 'colour = "green kryptonite glow"', ["green"]),
            ("d", "alpha = 1", ["1"]), ("d", "beta = 2", ["2"]), ("d", "gamma = 3", ["3"]),
            ("a", "alpha = 10", ["10"]), ("a", "beta = 20", ["20"]), ("a", "gamma = 30", ["30"]),
            ("d", "def unobtainium_hum(level):", []), ("d", "    return level / 4.0", ["4.0"]),
            ("a", "def unobtainium_hum(level, scale):", [", scale"]), ("a", "    # a new comment line", []), ("a", "    return level / scale", ["scale"]),
            ("d", "speed = fast(kryptonite)", []), ("a", "return [x for x in unobtainium_list if x.glows]", []),
            ("d", 'label = "<b>&amp; old</b>"', ["old"]), ("a", 'label = "<b>&amp; new</b>"', ["new"]),
            ("d", "x = 1", [" "]), ("a", "x  = 1", ["  "]), ("d", big + "0]", []), ("a", big + "1]", []),
            ("d", 'emoji = "😁"', ["😁"]), ("a", 'emoji = "😂"', ["😂"])]
words = probe["words"]
got = [(w["sign"], w["text"], [s[0] for s in w["spans"]]) for w in words]
expect(got == expected, "changed words are exactly the expected spans, and each row's text is unchanged:\n" +
       "\n".join(f"{g} != {e}" for g, e in zip(got, expected) if g != e))
expect([w["id"] for w in words] == [f"A2-all-f2-r{i}" for i in [1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 20, 21, 23, 24, 26, 27, 29, 30, 32, 33]],
       f"row ids are unchanged: {[w['id'] for w in words]}")
strong = {"d": "rgb(232, 165, 147)", "a": "rgb(174, 216, 146)"}  # --del-strong and --add-strong, light theme
expect(all(s[1] == strong[w["sign"]] and s[2] == "underline" for w in words for s in w["spans"]), "changed words have the strong tint and an underline")
expect(all(w["pre"] == "rgba(0, 0, 0, 0)" and w["others"] == 0 for w in words), "unchanged words carry only the row's tint")
expect(words[3]["wSyntax"] == 1, f"a changed word that is also a string keeps its syntax class inside its mark: {words[3]}")
# Syntax highlighting of A2's zeta.jl (a #== ==# block, a keyword, a comment, a triple-quoted string a line of which
# changes, a string), zeta.dyad (Modelica with # comments) and zz.kryptonite (unknown, so plain). The block comment's rows are hidden lines above the hunk.
syn = {(sign, text): runs for _, sign, text, runs in probe["syntax"]}
runs = lambda *parts: "".join(f"{c}{len(t)}" for c, t in parts)
expected_syntax = {
    (" ", "#=="): runs(("c", "#==")), (" ", "Glow tables for kryptonite."): runs(("c", "Glow tables for kryptonite.")), (" ", "==#"): runs(("c", "==#")),
    (" ", "function glow(level)  # how bright, from 0 to 10"): runs(("k", "function"), (".", " glow(level)  "), ("c", "# how bright, from 0 to 10")),
    ("d", "    second line of the label"): runs(("s", "    second line of the label")), ("a", "    second line, now brighter"): runs(("s", "    second line, now brighter")),
    (" ", '    return "kryptonite"'): runs((".", "    "), ("k", "return"), (".", " "), ("s", '"kryptonite"')), (" ", "end"): runs(("k", "end")),
    ("d", "glow = 1"): runs((".", "glow = 1")), ("a", "glow = 2"): runs((".", "glow = 2")),
    (" ", "component Glow"): runs(("k", "component"), (".", " Glow")), (" ", "  # how bright, from 0 to 10"): runs((".", "  "), ("c", "# how bright, from 0 to 10")),
    (" ", '  "Brightness of the glow."'): runs((".", "  "), ("s", '"Brightness of the glow."')), (" ", "Glows with kryptonite."): runs(("s", "Glows with kryptonite.")),
    ("a", "  glow = 2 * level"): runs((".", "  glow = "), ("n", "2"), (".", " * level"))}
wrong = {key: syn.get(key) for key, r in expected_syntax.items() if syn.get(key) != r}
expect(not wrong, f"syntax classes, as (row, class runs): {wrong}")
expect(not [w["text"] for w in words if w["lone"]], "no text node holds half of a surrogate pair")
expect(probe["movedWords"] == 0, "moved rows get no changed-word spans")
arrows = [int(re.search(r'id="A1-all" data-arrows="(\d+)"', d).group(1)) for d in (dom, original)]
expect(arrows[0] < arrows[1], f"the greedy file order shortens A1's move arrows: {arrows[0]}px vs {arrows[1]}px in git's order")
# No edge in the diagram runs through a book or the base plaque (touching an edge of one is fine).
def crossings(d):
    boxes = [tuple(map(float, b)) for b in re.findall(r'<rect (?:class="cover" )?x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="[45]">', d)]
    bad = []
    for path in re.findall(r'<path class="edge" d="(M[\d.][^"]*)"', d):
        pts = []
        for cmd, v in re.findall(r"([MHV])([\d.]+(?: [\d.]+)?)", path):
            pts.append(tuple(map(float, v.split())) if cmd == "M" else (float(v), pts[-1][1]) if cmd == "H" else (pts[-1][0], float(v)))
        bad += [path for (x1, y1), (x2, y2) in zip(pts, pts[1:]) for bx, by, bw, bh in boxes
                if max(x1, x2) > bx and min(x1, x2) < bx + bw and max(y1, y2) > by and min(y1, y2) < by + bh]
    return len(boxes), bad
covers = re.findall(r'<rect class="cover" x="([^"$]*)" y="([^"$]*)"', proto)
expect(len(covers) == 3 and len({x for x, _ in covers}) == 3 and all(re.fullmatch(r"[\d.]+", v) for c in covers for v in c),
       f"ids toString, constructor and hasOwnProperty each get a book in its own column: {covers}")
for name, d, books in [("the example", dom, 7), ("skip-stack.json", skip, 5), ("proto-stack.json", proto, 4)]:
    count, bad = crossings(d)
    expect(count == books and not bad, f"in {name}, no edge crosses one of its {count} books or the base: {bad}")
# Code text (--ink) and each syntax colour on every row tint, light and dark, has at least 4.5:1 contrast (WCAG), read from the CSS tokens.
token = lambda name: re.search(rf"--{name}:light-dark\((#\w{{6}}),(#\w{{6}})\)", built).groups()
def luminance(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
ratio = lambda a, b: (max(luminance(a), luminance(b)) + .05) / (min(luminance(a), luminance(b)) + .05)
inks = ["ink"] + [f"syn-{c}" for c in "kscnbf"]
low = [(i, t, theme, round(ratio(token(i)[theme], token(t)[theme]), 2)) for i in inks for t in ["paper", "paper2", "add", "del", "add-strong", "del-strong"]
       for theme in (0, 1) if ratio(token(i)[theme], token(t)[theme]) < 4.5]
expect(not low, f"code text and syntax colours on the row tints have 4.5:1 contrast in light (0) and dark (1): {low}")
# The page loads nothing from the network: no remote link, script, image, @import or url() outside the diff data.
page = re.sub(r'<script type="application/json" id="data">.*?</script>', "", built, flags=re.S)
remote = re.findall(r'<(?:link|script|img)\b[^>]*(?:href|src)=["\']?https?:[^>]*>|@import[^;]*|url\(\s*["\']?https?:[^)]*\)', page, re.I)
expect(not remote, f"the page loads nothing from the network: {remote}")
print(f"AntiqueSteps check ok (A1 move arrows {arrows[0]}px, {arrows[1]}px in git's order)")
PY
