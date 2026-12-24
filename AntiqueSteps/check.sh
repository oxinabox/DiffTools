#!/usr/bin/env bash
# Self-check. First the unit tests (tests/*.test.js and ../shared/*.test.js with node; tests/test_*.py with pytest). Then
# the parts that need git or a browser: it builds the example stack and some odd repos in a temp dir, renders the page in
# headless Chromium, and checks the nodes, commit groups, red/green rows, the move ribbons and their greedy file order,
# selecting one node by click, Tab, Space and Enter on the diagram's books, the hot snapshot (and the theme in it), every theme's cheap checks (tests/themes.js, with comments on the page),
# the comments (composer, drafts, Submit, anchors, outdated box, tests/comments.js against a stub of the db; tests/sequences.js: Submit sends what was made, with slow writes), hidden lines, pending steps, that
# book text fits its book, and, at 900, 1366, 1920 and 2400px wide, that file boxes float side by side and the few long lines scroll
# in their own boxes, that the page never scrolls sideways, and that move ribbons meet their rows.
# Needs git, Poetry, node 22 and chromium ($CHROMIUM).
set -euo pipefail
cd "$(dirname "$0")"
# Python is the Poetry environment's (pyproject.toml, poetry.lock): every python3 below is its interpreter.
poetry install --quiet
PATH="$(poetry env info --path)/bin:$PATH"
# Unit tests first: the pure JS (node) and the Python parts.
node --test --test-reporter=dot 'tests/*.test.js' '../shared/*.test.js'
poetry run pytest -q
# fixture commits must not depend on the machine's git config
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
tmp=$(mktemp -d)
# The browsers the harness scripts start put their profiles under $TMPDIR; here that is a folder of this run, so what outlives it can be told from other runs'.
mkdir "$tmp/browsers"; export TMPDIR="$tmp/browsers"
trap 'rm -rf "$tmp"' EXIT
dump() { # PAGE_FILE [CHROMIUM_FLAGS...]: the page's DOM after its script has run
    ../shared/chromium.sh --virtual-time-budget=5000 "${@:2}" --dump-dom "file://$1" 2>/dev/null
}
example/make_repo.sh "$tmp/repo" >/dev/null
cp example/stack.json example/tiny-stack.json example/moves-stack.json example/notes.json "$tmp"
# The repo asks for an external diff and a textconv driver on every file; the build must run neither.
printf '#!/bin/sh\ntouch "%s/driver-ran"\ncat "$1" 2>/dev/null\nexit 0\n' "$tmp" >"$tmp/driver.sh" && chmod +x "$tmp/driver.sh"
git -C "$tmp/repo" config diff.external "$tmp/driver.sh" && git -C "$tmp/repo" config diff.conv.textconv "$tmp/driver.sh"
# Attributes outside the commits must not count: this clone's info/attributes marks every file generated, and the
# global config's attributes file marks every .py file generated; only the committed .gitattributes may decide.
printf '* diff=conv\n* linguist-generated\n' >"$tmp/repo/.git/info/attributes"
echo '*.py linguist-generated' >"$tmp/global-attributes" && printf '[core]\n\tattributesFile = %s\n' "$tmp/global-attributes" >"$tmp/global-config"
GIT_CONFIG_GLOBAL="$tmp/global-config" GIT_EXTERNAL_DIFF="$tmp/driver.sh" python3 build.py "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json"
python3 - "$tmp/index.html" <<'PY'
import sys
from tests.page_data import data_of
data = data_of(sys.argv[1])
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
import sys
from tests.page_data import data_of
h = data_of(sys.argv[1])["nodes"][0]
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
import sys
from tests.page_data import data_of
m = data_of(sys.argv[1])["nodes"][3]
assert m["diff"] == "" and len(m["commits"]) == 1, f"AntiqueSteps check failed: M against the merge of X, Y and Z: {m['diff']!r}"
PY

# A conflict: X and Y change one line differently; M merges them and resolves it. merge-tree exits 1 but still writes the
# tree, conflict markers included, so M's diff against it removes the markers and adds the resolution.
git -C "$tmp" init -q -b main conflict && printf 'one\ntwo\nthree\n' >"$tmp/conflict/f.txt" && git -C "$tmp/conflict" add -A && git -C "$tmp/conflict" commit -qm base
for b in x y; do git -C "$tmp/conflict" checkout -q -b $b main && sed -i "s/two/$b/" "$tmp/conflict/f.txt" && git -C "$tmp/conflict" commit -qam $b; done
git -C "$tmp/conflict" checkout -q -b m x && { git -C "$tmp/conflict" -c rerere.enabled=false merge -q y -m resolve >/dev/null || true; }
printf 'one\nboth\nthree\n' >"$tmp/conflict/f.txt" && git -C "$tmp/conflict" -c rerere.enabled=false commit -qam resolve
echo '{"repo": "conflict", "main": "main", "nodes": [{"id": "X", "branch": "x"}, {"id": "Y", "branch": "y"}, {"id": "M", "branch": "m", "parents": ["X", "Y"]}]}' >"$tmp/conflict.json"
python3 build.py "$tmp/conflict.json" "$tmp/conflict.html"
python3 - "$tmp/conflict.html" <<'PY'
import sys
from tests.page_data import data_of
d = data_of(sys.argv[1])["nodes"][2]["diff"]
assert all(line in d.split("\n") for line in ["-<<<<<<< x", "-=======", "->>>>>>> y", "-x", "-y", "+both"]), f"AntiqueSteps check failed: M resolves a conflict, so its diff against the conflicted merge removes the markers: {d!r}"
PY

# R renames tables.gen.txt, unchanged, to tables.out, which only R's .gitattributes marks generated; adds the same
# bytes as same.dyad, highlighted, and as same.kryptonite, an unknown extension, so plain; and renames glow.dyad to
# glow.kryptonite with a line changed, so its removed row is highlighted as Dyad and its added row is plain; and turns
# the symlink link.txt into a regular file that R's .gitattributes marks generated, which keeps its rows; and renames
# old.go, unchanged and generated by its first line, to new.go, which only its text says is generated. Files without rows:
# new.go again, a.bin renamed to b.bin, glow.sh made executable, and an empty file added. And constructor and __proto__,
# names that every JavaScript object has, both edited, the first one generated. And in.png, a symlink that becomes a picture,
# out.png, the other way round, and glow.txt, a symlink that becomes a text file. glow.kryptonite, constructor and c.bin also become executable.
git -C "$tmp" init -q -b main renames && echo '*.gen.txt linguist-generated' >"$tmp/renames/.gitattributes" && echo kryptonite >"$tmp/renames/tables.gen.txt" && ln -s tables.gen.txt "$tmp/renames/link.txt"
printf '%s\n' '// Code generated by foo. DO NOT EDIT.' '' 'package glow' >"$tmp/renames/old.go"
printf 'glow\0' | tee "$tmp/renames/a.bin" >"$tmp/renames/c.bin" && printf '\1' >>"$tmp/renames/c.bin" && echo 'echo glow' >"$tmp/renames/glow.sh"
printf 'one\ntwo\n' | tee "$tmp/renames/constructor" >"$tmp/renames/__proto__"
ln -s target "$tmp/renames/in.png" && example/make_picture.py "$tmp/renames/out.png" 640 400 0.5 && ln -s target "$tmp/renames/glow.txt"
printf '%s\n' '# How brightly kryptonite glows, and in what colour.' 'component Glow' '  # the brightness, from 0 to 10' \
    '  parameter level::Real = 1' '  # the colour, green unless set' '  parameter colour::String = "green"' 'end' >"$tmp/renames/glow.dyad"
git -C "$tmp/renames" add -A && git -C "$tmp/renames" commit -qm base && git -C "$tmp/renames" checkout -qb r && git -C "$tmp/renames" mv tables.gen.txt tables.out
git -C "$tmp/renames" mv a.bin b.bin && chmod +x "$tmp/renames/glow.sh" && touch "$tmp/renames/empty.txt"
printf 'one\nthree\n' | tee "$tmp/renames/constructor" >"$tmp/renames/__proto__"
mv "$tmp/renames/out.png" "$tmp/renames/in.png" && ln -s target "$tmp/renames/out.png" && rm "$tmp/renames/glow.txt" && printf 'one\ntwo\n' >"$tmp/renames/glow.txt"
git -C "$tmp/renames" mv old.go new.go && git -C "$tmp/renames" mv glow.dyad glow.kryptonite && sed -i 's/= 1/= 2/' "$tmp/renames/glow.kryptonite"
printf 'new\0' >"$tmp/renames/c.bin" && chmod +x "$tmp/renames/glow.kryptonite" "$tmp/renames/constructor" "$tmp/renames/c.bin"
rm "$tmp/renames/link.txt" && echo unobtainium >"$tmp/renames/link.txt" && printf '%s\n' '*.out linguist-generated' 'link.txt linguist-generated' 'constructor linguist-generated' >"$tmp/renames/.gitattributes" && printf '%s\n' '# glow' 'component Glow' 'end' | tee "$tmp/renames/same.dyad" >"$tmp/renames/same.kryptonite"
git -C "$tmp/renames" add -A && git -C "$tmp/renames" commit -qm rename
echo '{"repo": "renames", "main": "main", "nodes": [{"id": "R", "branch": "r"}]}' >"$tmp/renames.json"
python3 build.py "$tmp/renames.json" "$tmp/renames.html"
dump "$tmp/renames.html" >"$tmp/renames-dom.html"
python3 - "$tmp/renames-dom.html" <<'PY'
import html, re, sys
from tests.page_data import data_of
dom = open(sys.argv[1]).read()
r = data_of(sys.argv[1])["nodes"][0]
assert sorted(r["generated"]) == sorted(r["commits"][0]["generated"]) == ["constructor", "link.txt", "new.go", "tables.out"] and "\n+unobtainium\n" in r["diff"], \
    f"AntiqueSteps check failed: a rename into a generated path, and a symlink turned generated file: {r['generated']}"
box = lambda path: re.search(rf'<div class="file"[^>]*><h4>{path}<[\s\S]*?(?=<div class="file"|$)', dom.split('id="R-all"')[1]).group(0)
classes = {path: sorted(set(re.findall(r'class="t-(.)"', box(path)))) for path in ["same.dyad", "same.kryptonite"]}
assert classes == {"same.dyad": ["c", "k"], "same.kryptonite": []}, f"AntiqueSteps check failed: syntax of the same bytes under two extensions: {classes}"
rows = {sign: sorted(set(re.findall(r'class="t-(.)"', row))) for sign, row in re.findall(r'<div class="row (a|d)"[^>]*>([\s\S]*?)</div>', box("glow.kryptonite"))}
assert rows == {"d": ["b", "k", "n"], "a": []}, f"AntiqueSteps check failed: glow.dyad renamed to glow.kryptonite, syntax of its removed (d) and added (a) rows: {rows}"
says = {path: re.findall(r'<p class="empty">(.*?)</p>|class="(?:row|show-gen)', box(path)) for path in ["new.go", "b.bin", "glow.sh", "empty.txt"]}
assert says == {"new.go": ["Renamed from old.go, content unchanged."], "b.bin": ["Renamed from a.bin, content unchanged."],
    "glow.sh": ["Mode changed from 100644 to 100755, content unchanged."], "empty.txt": ["This file is empty."]}, f"AntiqueSteps check failed: a file without rows says why: {says}"
modes = sorted(re.findall(r'<h4>([\w.]+)<(?:(?!</h4>)[\s\S])*?mode changed from 100644 to 100755', dom.split('id="R-all"')[1]))
assert modes == ["c.bin", "constructor", "glow.kryptonite"], f"AntiqueSteps check failed: a changed file whose mode changed too says so in its header, and only there: {modes}"
edited = {path: re.findall(r'<pre>(\w+)</pre>', box(path)) for path in ["constructor", "__proto__"]}
assert edited == {path: ["one", "two", "three"] for path in edited}, f"AntiqueSteps check failed: files named like a part of every JavaScript object show their lines: {edited}"
two = {path: [(re.search(r'<em>(.*?)</em>', b).group(1), re.findall(r'<figcaption>(\w+)|<pre>(\w+)</pre>|(hidden) line', b)) for b in re.findall(rf'<div class="file"[^>]*><h4>{path}<[\s\S]*?(?=<div class="file"|$)', dom.split('id="R-all"')[1])]
       for path in ["in.png", "out.png", "glow.txt"]}
assert two == {"in.png": [("deleted", [("", "target", "")]), ("new", [("After", "", "")])], "out.png": [("deleted", [("Before", "", "")]), ("new", [("", "target", "")])],
    "glow.txt": [("deleted", [("", "target", "")]), ("new", [("", "one", ""), ("", "two", "")])]}, f"AntiqueSteps check failed: a symlink that becomes a file, and the other way round, has two boxes, each with its own side: {two}"
for part, diff in (dom.split('id="R-all"')[1], r["diff"]), (dom.split('id="R-all"')[0], r["commits"][0]["diff"]):
    shown = sorted((sign, html.unescape(re.sub(r"<.*?>", "", text))) for sign, text in re.findall(r'<div class="row (?:m )?([ad])".*?<pre>(.*?)</pre>', part, re.S))
    lines = sorted(("a" if line[0] == "+" else "d", line[1:]) for section in diff.split("diff --git ") for line in section.partition("\n@@")[2].split("\n")[1:] if line[:1] in ("+", "-"))
    assert lines and shown == lines, f"AntiqueSteps check failed: every added and removed line of a diff is on the page: {set(lines) ^ set(shown)}"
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
import sys
from tests.page_data import data_of
p = data_of(sys.argv[1])["nodes"][0]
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
# One node is shown at a time: S1 by default, S2 with --node.
for node in S1 S2; do
    python3 build.py "$tmp/subs.json" "$tmp/subs.html" --node $node
    dump "$tmp/subs.html" | python3 -c '
import re, sys
boxes = re.findall(r"<div class=\"file\"[^>]*><h4>sub<em>.*?</div></div>", sys.stdin.read())
rows = [b.count("<pre>Subproject commit ") for b in boxes]
# commits of S1: +1, then -1 +1; whole S1: +1; commit and whole of S2: -1 each
assert rows == {"S1": [1, 2, 1], "S2": [1, 1]}["'$node'"] and not any("hidden line" in b for b in boxes), f"AntiqueSteps check failed: submodule rows of '$node' {rows}"'
done

# Stacks build.py must refuse. The rules are unit-tested in test_stack.py; here, that the CLI is wired to them (a duplicate
# id), and a path git quotes, which needs a repo.
fails() { # STACK_JSON EXPECTED_MESSAGE [BUILD_OPTIONS...]
    echo "$1" >"$tmp/bad.json"
    if python3 build.py "$tmp/bad.json" "$tmp/bad.html" "${@:3}" 2>"$tmp/bad.err"; then echo "AntiqueSteps check failed: built $1" >&2; exit 1; fi
    grep -qF -- "$2" "$tmp/bad.err" || { echo "AntiqueSteps check failed: expected '$2', got: $(cat "$tmp/bad.err")" >&2; exit 1; }
}
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}]}' "node ids must be unique"
# one node shows at a time: a list is refused, naming --node (and so is the old --nodes, whose usage line names --node); a pending or unknown id too
two='{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "feeds-a1"}, {"id": "B2", "branch": "feeds-a2"}, {"id": "P"}]}'
fails "$two" "--node takes one node id, not a list ('A1,B2')" --node A1,B2
fails "$two" "[--node NODE]" --nodes A1,B2
fails "$two" "--node has an unknown or pending id 'P'" --node P
fails "$two" "--node has an unknown or pending id 'Z'" --node Z
git -C "$tmp" init -q -b main quoted && git -C "$tmp/quoted" commit -q --allow-empty -m start
git -C "$tmp/quoted" checkout -qb tabbed && printf 'kryptonite\n' >"$tmp/quoted/a"$'\t'"b" && git -C "$tmp/quoted" add -A
git -C "$tmp/quoted" commit -qm tab
fails '{"repo": "quoted", "main": "main", "nodes": [{"id": "Q", "branch": "tabbed"}]}' "node Q: file names git quotes, or that contain ' b/', are not supported"
# Without its two packages (pyproject.toml) the build stops and names the command to run; it never writes a page without syntax colours.
# (-S: Python without site-packages, so neither can be imported.)
if python3 -S build.py "$tmp/stack.json" "$tmp/uncoloured.html" 2>"$tmp/bad.err" || [ -e "$tmp/uncoloured.html" ] ||
    ! grep -qF 'poetry install && poetry run python build.py' "$tmp/bad.err"; then
    echo "AntiqueSteps check failed: without its packages the build must stop and say what to run: $(cat "$tmp/bad.err")" >&2; exit 1
fi

# A Latin-1 file ("café", the é as the single byte E9) is not UTF-8: the build goes on, with U+FFFD where the bytes do not decode.
git -C "$tmp" init -q -b main latin1 && git -C "$tmp/latin1" commit -q --allow-empty -m start && git -C "$tmp/latin1" checkout -qb l
printf 'caf\351\n' >"$tmp/latin1/menu.txt" && git -C "$tmp/latin1" add -A && git -C "$tmp/latin1" commit -qm menu
echo '{"repo": "latin1", "main": "main", "nodes": [{"id": "L", "branch": "l"}]}' >"$tmp/latin1.json"
python3 build.py "$tmp/latin1.json" "$tmp/latin1.html"
python3 - "$tmp/latin1.html" <<'PY'
import sys
from tests.page_data import data_of
l = data_of(sys.argv[1])
got = ["\n+caf\ufffd" in l["nodes"][0]["diff"], list(l["blobs"].values())]
assert got == [True, ["caf\ufffd\n"]], f"AntiqueSteps check failed: a Latin-1 file builds, with U+FFFD for its bad byte: {got}"
PY

# Only LF ends a line. In cr.py a lone CR is in a removed, an added, an unchanged and a hidden line, crlf.py ends its lines in CRLF, and breaks.py has the breaks
# that only some other programs know. Every line of the page, hidden ones too, is the file's own at that number; a lone CR shows as ␍, that of a CRLF not at all.
lines() { # before|after: the three files, committed
    python3 - "$tmp/lines" "$1" <<'PY'
import sys
from pathlib import Path
lines = [f"x{i} = {i}  # glow" for i in range(1, 31)]
lines[2], lines[17] = "def hidden(): pass\r# after a CR", "def near(): pass\r# after a CR"
lines[15] += "\r# head"  # git quotes this one after the @@
lines[19] = "added = 'new'\r# new text" if sys.argv[2] == "after" else "removed = 'old'\r# old text"
text = "\n".join(lines) + "\n"
for name, content in {"cr.py": text, "crlf.py": text.replace("\r", "").replace("\n", "\r\n"), "breaks.py": text.replace("\r", "\u2028 \x0c \x0b \x85")}.items():
    Path(sys.argv[1], name).write_bytes(content.encode())
PY
    git -C "$tmp/lines" add -A && git -C "$tmp/lines" commit -qm "$1"
}
git -C "$tmp" init -q -b main lines && git -C "$tmp/lines" config core.autocrlf false
lines before && git -C "$tmp/lines" checkout -qb w && lines after
echo '{"repo": "lines", "main": "main", "nodes": [{"id": "W", "branch": "w"}]}' >"$tmp/lines.json"
python3 build.py "$tmp/lines.json" "$tmp/lines.html"
dump "$tmp/lines.html" >"$tmp/lines-dom.html"
python3 - "$tmp/lines-dom.html" "$tmp/lines" <<'PY'
import html, re, subprocess, sys
with open(sys.argv[1], newline="") as page:
    whole = page.read().split('id="W-all"')[1]
for name in ("cr.py", "crlf.py", "breaks.py"):
    box = re.search(rf'<h4>{name}<[\s\S]*?(?=<div class="file"|$)', whole).group(0)
    shown = {"old": {}, "new": {}}
    for side, line, text in re.findall(r'data-side="(old|new)" data-line="(\d+)".*?<pre>(.*?)</pre>', box, re.S):
        shown[side][int(line)] = html.unescape(re.sub(r"<.*?>", "", text))
    old, new = (subprocess.run(["git", "-C", sys.argv[2], "show", f"{ref}:{name}"], check=True, capture_output=True).stdout.decode()
                .replace("\r\n", "\n").replace("\r", "␍").split("\n")[:-1] for ref in ("main", "w"))
    assert shown == {"old": {20: old[19]}, "new": dict(enumerate(new, 1))}, f"AntiqueSteps check failed: {name}: every line of the page is git's: {shown}"
    head, = re.findall(r'<pre class="gap"[^>]*>(@@.*?) · ', box, re.S)
    assert head == "@@ -17,7 +17,7 @@ " + new[15], f"AntiqueSteps check failed: {name}: the line that git quotes in the hunk's header is whole: {head!r}"
    assert box.count('<span class="t-k">def</span> <span class="t-f">') == 2, f"AntiqueSteps check failed: {name}: syntax colours are on their own lines"
PY

# Keyboard-only use of the books, with real key events (tests/keys.js), before the probes below change the page.
node tests/keys.js "$tmp/index.html"
# The System / Light / Dark toggle beside the picker: markup, attribute, every theme painted in the forced scheme whatever the OS prefers, keys, layout, independence.
node tests/scheme.js "$tmp/index.html"
# The toggle and the comments on one page (the db stub): toggling leaves cards and the open composer alone, both are in the viewer's snapshot, layout, Submit.
node tests/coexist.js "$tmp/index.html"
# Every theme in css/themes/, light and dark: contrast, add/remove tints, signs, the chosen book, no sideways scroll, no network, reduced motion.
node tests/themes.js "$tmp/index.html"
# The picker shows the theme the stack.json names (the saved-snapshot source is in hotprobe.js, below).
python3 -c 'import json, sys; s = json.load(open(sys.argv[1])); s["theme"] = "signal"; json.dump(s, open(sys.argv[2], "w"))' "$tmp/stack.json" "$tmp/themed.json"
python3 build.py "$tmp/themed.json" "$tmp/themed.html" --notes "$tmp/notes.json"
# Early failures must not strand a browser: an unknown theme and a wrong picker value both make a script fail, on purpose.
! node tests/themes.js "$tmp/index.html" --theme no-such-theme 2>/dev/null || { echo "AntiqueSteps check failed: themes.js accepted an unknown --theme" >&2; exit 1; }
! node tests/picker.js "$tmp/themed.html" library Library 2>/dev/null || { echo "AntiqueSteps check failed: picker.js accepted the wrong theme" >&2; exit 1; }
node tests/picker.js "$tmp/themed.html" signal "$(head -1 css/themes/signal.css | sed 's#^/\* \(.*\) \*/$#\1#')"
# Comments, against a stub of the artifact database: composer, drafts, counter, no-db note (and more as it grows; see the header of tests/comments.js).
node tests/comments.js "$tmp/index.html"
# Verdicts: the panel, the keys, what Submit writes, stale verdicts remembered and shown, the tone from the verdict only (tests/verdict.js, against the same stub).
node tests/verdict.js "$tmp/index.html"
# Submit sends exactly what the reviewer made, at any moment of add/edit/save/cancel/delete, with slow and jittery db writes (tests/sequences.js).
node tests/sequences.js "$tmp/index.html"
# A node's description, with the hostile text of tests/test_describe.py in it: nothing in it runs or breaks the page (tests/describe.js).
# Its picture, docs/p.png, is in a copy of the repo, as the example has none; and once more as docs/g.png, marked generated. docs/b.bin is no picture.
cp -r "$tmp/repo" "$tmp/pictured" && git -C "$tmp/pictured" checkout -q feeds-a1 && mkdir "$tmp/pictured/docs" && cp docs/description.png "$tmp/pictured/docs/p.png"
printf 'glow\0' >"$tmp/pictured/docs/b.bin" && cp docs/description.png "$tmp/pictured/docs/g.png" && echo 'docs/g.png linguist-generated' >"$tmp/pictured/.gitattributes"
git -C "$tmp/pictured" add docs .gitattributes && git -C "$tmp/pictured" commit -qm picture
python3 - "$tmp/stack.json" "$tmp/described.json" <<'PY'
import json, sys
from tests.test_describe import HOSTILE
stack = json.load(open(sys.argv[1]))
stack["repo"] = "pictured"
stack["nodes"][0]["description"] = "<details><summary>First</summary>\n\nfold-out\n\n</details>\n\n" + HOSTILE
json.dump(stack, open(sys.argv[2], "w"))
PY
python3 build.py "$tmp/described.json" "$tmp/described.html" >/dev/null 2>&1
node tests/describe.js "$tmp/described.html" A1 A2
# In the commit and in the whole diff, the boxes of docs/b.bin and of the generated picture say that their content is not shown, and offer nothing to open; docs/p.png shows.
dump "$tmp/described.html" | python3 -c '
import re, sys
boxes = re.findall(r"<div class=\"file\"[^>]*>(<h4>docs/.*?</div>)", sys.stdin.read(), re.S)
pictured = [b for b in boxes if "<h4>docs/p.png<" in b]
assert len(pictured) == 2 and all("<figure>" in b for b in pictured), f"AntiqueSteps check failed: docs/p.png shows as a picture: {pictured}"
says = "</h4><p class=\"empty\">This is a binary file, so its content is not shown.</p></div>"
boxes = [b for b in boxes if b not in pictured]
assert boxes == ["<h4>docs/b.bin<em>new</em>" + says, "<h4>docs/g.png<em>new</em><em>generated</em>" + says] * 2, f"AntiqueSteps check failed: a binary file says that its content is not shown: {boxes}"'
# Changed pictures: Before and After in their boxes, nothing moves when they load, full size on a press (tests/pictures.js).
cp example/pictures-stack.json "$tmp" && python3 build.py "$tmp/pictures-stack.json" "$tmp/pictures.html" --node P1 >/dev/null
node tests/pictures.js "$tmp/pictures.html"
sleep 1   # no browser or profile of this run outlives the scripts above (cdp.js and keys.js clean up on every way out)
left=$( { ls -d "$TMPDIR"/as-cdp-* "$TMPDIR"/keys-* 2>/dev/null; pgrep -f -- "--user-data-dir=$TMPDIR/" || true; } )
[ -z "$left" ] || { echo "AntiqueSteps check failed: a browser or its profile outlived its script: $left" >&2; exit 1; }
cp tests/probe.js tests/hotprobe.js tests/fit.js tests/boxes.js tests/tiny.js tests/under.js "$tmp"

# --node picks the node shown at load. The viewer's hot reload hands the saved state back after a republish: the stub keeps the
# page's snapshot function and ready callback, and hotprobe.js plays the viewer. B1 is --node's value, so an unknown id falls to B1.
python3 build.py "$tmp/stack.json" "$tmp/node-b1.html" --notes "$tmp/notes.json" --node B1
dump "$tmp/node-b1.html" >"$tmp/node-b1-dom.html"
sed 's#<head>#<head><script>window.claude = { hot: { snapshot(f) { window.__snap = f }, ready(f) { window.__start = f } } }</script>#; s#</body>#<script src="hotprobe.js"></script></body>#' "$tmp/node-b1.html" >"$tmp/hot.html"
dump "$tmp/hot.html" >"$tmp/hot-dom.html"
python3 - "$tmp/node-b1-dom.html" "$tmp/hot-dom.html" <<'PY'
import html, json, re, sys
dom, hot = open(sys.argv[1]).read(), json.loads(html.unescape(re.search(r'<pre id="hot">(.*?)</pre>', open(sys.argv[2]).read(), re.S).group(1)))
def expect(got, want, what):
    if got != want:
        sys.exit(f"AntiqueSteps check failed: {what}: {got} != {want}")
state = lambda node, snap_open, dom_open, theme="library": {"snap": {"sel": node, "open": snap_open, "theme": theme, "scheme": "system", "compose": None}, "pressed": [f"book-{node}"], "shown": [f"node-{node}"], "open": dom_open,
                                                            "attr": theme, "picked": theme}
expect(re.findall(r'<section [^>]*id="(node-[\w-]+)"', dom), ["node-B1"], "--node B1 builds only B1 into the page")
expect(re.findall(r'id="(book-[\w-]+)"[^>]*aria-pressed="true"', dom), ["book-B1"], "--node B1 presses only B1's book")
b1, a1 = hot["b1"], hot["a1"]
expect(hot["restored"], state("C1", [b1], []), "the saved node is shown; B1's open commit is kept, though C1 has no such commit on screen; a commit that is gone is dropped")
expect(hot["unknown"], state("B1", [b1], [b1]), "an unknown saved id falls back to --node's node, and an open commit shows open")
expect(hot["oldPage"], state("B1", [], []), "a selection saved as a list, by an older page, is not a known node")
expect(hot["clicked"], state("A1", [], []), "clicking a book changes the snapshot's node")
expect(hot["opened"], state("A1", [a1], [a1]), "opening a commit changes the snapshot's open commits")
expect(hot["away"], state("B1", [a1, b1], [b1]), "switching node keeps the other node's open commits in the snapshot, even as a commit of the new node is toggled")
expect(hot["back"], state("A1", [a1], [a1]), "and switching back shows them open again")
expect([hot["y0"] > 1000, hot["y1"] >= hot["y0"]], [True, True], f"opening a commit does not scroll the page back up to the diagram ({hot['y0']} -> {hot['y1']}; the browser may move it down to keep what is on screen)")
expect(hot["closed"], state("A1", [], []), "closing an open commit drops it from the snapshot, so it stays closed after a republish")
expect(hot["themed"], state("A1", [], [], "paperink"), "a saved theme comes back: on the page root, in the picker and in the snapshot")
expect(hot["picked"], state("A1", [], [], "library"), "choosing a theme in the picker changes the page root and the snapshot")
expect([hot["schemed"], hot["schemedAttr"], hot["schemedPressed"]], [{"sel": "A1", "open": [], "theme": "paperink", "scheme": "dark", "compose": None}, "dark", ["dark"]], "a saved colour scheme comes back: on the page root, on the toggle and in the snapshot")
expect([hot["noScheme"], hot["noSchemeAttr"], hot["noSchemePressed"], hot["badScheme"]], ["system", None, ["system"], "system"], "a snapshot without a scheme, or with an unknown one, means System, which sets no data-theme")
expect([hot["clickedScheme"], hot["clickedAttr"]], ["light", "light"], "pressing Light changes the snapshot and the page root")
PY

# A first node that is pending cannot be shown: the default is the first node with a branch (here R, a stack of one buildable node).
echo '{"repo": "renames", "main": "main", "nodes": [{"id": "P0", "title": "Later"}, {"id": "R", "branch": "r"}]}' >"$tmp/firstpending.json"
python3 build.py "$tmp/firstpending.json" "$tmp/firstpending.html"
dump "$tmp/firstpending.html" | python3 -c '
import re, sys
dom = sys.stdin.read()
got = [re.findall(r"<section [^>]*id=\"(node-[\w-]+)\"", dom), re.findall(r"id=\"(book-[\w-]+)\"[^>]*aria-pressed=\"true\"", dom)]
assert got == [["node-R"], ["book-R"]], f"AntiqueSteps check failed: with the first node pending, the first node with a branch is shown: {got}"'

# Only the selected node is built: S changes one line of a small file and T, on S, every other line of a 3000-line file, about 4500
# rows a diff (and as many hidden context rows). With S shown, none of T's rows or ids are in the page; with T shown they are, so the check is not vacuous.
git -C "$tmp" init -q -b main big && seq 1 3000 | sed 's/^/line /' >"$tmp/big/big.txt" && seq 1 5 >"$tmp/big/small.txt" && git -C "$tmp/big" add -A && git -C "$tmp/big" commit -qm base
git -C "$tmp/big" checkout -qb s && sed -i '1s/.*/first/' "$tmp/big/small.txt" && git -C "$tmp/big" commit -qam one
git -C "$tmp/big" checkout -qb t && sed -i '2~2s/^line/changed/' "$tmp/big/big.txt" && git -C "$tmp/big" commit -qam many
echo '{"repo": "big", "main": "main", "nodes": [{"id": "S", "branch": "s"}, {"id": "T", "branch": "t", "parents": ["S"]}]}' >"$tmp/big.json"
python3 build.py "$tmp/big.json" "$tmp/big-s.html" && python3 build.py "$tmp/big.json" "$tmp/big-t.html" --node T
dump "$tmp/big-s.html" >"$tmp/big-s-dom.html" && dump "$tmp/big-t.html" >"$tmp/big-t-dom.html"
python3 - "$tmp/big-s-dom.html" "$tmp/big-t-dom.html" <<'PY'
import re, sys
s, t = (open(p).read() for p in sys.argv[1:3])
rows = lambda d: len(re.findall(r'<div class="row ', d))
got = [rows(s), len(re.findall(r'id="T-', s)), rows(t) >= 3000, len(re.findall(r'id="S-', t))]
assert got[0] < 50 and got[1:] == [0, True, 0], f"AntiqueSteps check failed: only the selected node's rows are in the page: S shown has {got[0]} rows and {got[1]} T ids; T shown has 3000+ rows {got[2]}, S ids {got[3]}"
PY

sed -i 's#</body>#<script src="fit.js"></script><script src="boxes.js"></script><script src="probe.js"></script></body>#' "$tmp/index.html"
render() { dump "$tmp/index.html$2" --hide-scrollbars --window-size="$1",1000 ||
    { echo "AntiqueSteps check failed: Chromium crashed rendering the page at $1px (a lone surrogate in the DOM is one cause)" >&2; exit 1; }; }
render 1366 "" >"$tmp/dom.html"
render 1366 "?order=original" >"$tmp/original.html"
render 1920 "" >"$tmp/wide.html"
render 900 "" >"$tmp/narrow.html"
render 2400 "" >"$tmp/huge.html"
# The layout fixture: many tiny files, a 200-character line, a file of one 600-character line, two files of long lines.
python3 build.py "$tmp/tiny-stack.json" "$tmp/tiny.html"
sed -i 's#</body>#<script src="boxes.js"></script><script src="tiny.js"></script></body>#' "$tmp/tiny.html"
for w in 900 1366 1920; do dump "$tmp/tiny.html" --hide-scrollbars --window-size=$w,1000 >"$tmp/tiny-$w.html"; done
# The moves fixture: M1 (three files merge into a fourth, so a ribbon has a box in its way) and S1 (one file split into four).
python3 build.py "$tmp/moves-stack.json" "$tmp/under.html" --node M1
sed -i 's#</body>#<script src="boxes.js"></script><script src="under.js"></script></body>#' "$tmp/under.html"
for w in 900 1366 1920 2400; do dump "$tmp/under.html" --hide-scrollbars --window-size=$w,5000 >"$tmp/under-$w.html"; done
# In git's file order common.py comes first in M1, so a ribbon runs westwards: the greedy order never makes one here.
dump "$tmp/under.html?order=original" --hide-scrollbars --window-size=1366,5000 >"$tmp/under-original.html"
# A selected book that starts off-screen in the wide diagram is scrolled into view (C1 is in the third column; the window is 600px wide).
python3 build.py "$tmp/stack.json" "$tmp/c1.html" --notes "$tmp/notes.json" --node C1
sed -i 's#</body>#<script src="fit.js"></script></body>#' "$tmp/c1.html"
dump "$tmp/c1.html" --window-size=600,900 >"$tmp/c1-dom.html"
# A diagram whose edge from P to S skips the columns of Q and R; all its steps are pending, so it reads no repo. Its books carry
# long titles, summaries and states, and the fit check (tests/fit.js) measures them at two widths.
python3 build.py example/skip-stack.json "$tmp/skip.html"
sed -i 's#</body>#<script src="fit.js"></script></body>#' "$tmp/skip.html"
dump "$tmp/skip.html" --window-size=1366,900 >"$tmp/skip-dom.html"
dump "$tmp/skip.html" --window-size=900,900 >"$tmp/skip-narrow-dom.html"
# Node ids that are also names on every JavaScript object (toString, constructor, hasOwnProperty).
python3 build.py example/proto-stack.json "$tmp/proto.html"
sed -i 's#</body>#<script src="fit.js"></script></body>#' "$tmp/proto.html"
dump "$tmp/proto.html" --window-size=1366,900 >"$tmp/proto-dom.html"
python3 - "$tmp/dom.html" "$tmp/original.html" "$tmp/wide.html" "$tmp/narrow.html" "$tmp/skip-dom.html" "$tmp/proto-dom.html" "$tmp/skip-narrow-dom.html" "$tmp/c1-dom.html" "$tmp" "$tmp/huge.html" <<'PY'
import html, json, re, sys
import gitread, layout
from tests.page_data import data_of
dom, original, wide, narrow, skip, proto, skip_narrow, c1_narrow = (open(p).read() for p in sys.argv[1:9])
def expect(ok, what):
    if not ok:
        sys.exit(f"AntiqueSteps check failed: {what}")
def probe_of(d):
    return json.loads(html.unescape(re.search(r'<pre id="probe"[^>]*>(.*?)</pre>', d).group(1)))
def books_of(d):
    return json.loads(html.unescape(re.search(r'<pre id="books"[^>]*>(.*?)</pre>', d).group(1)))
probe = probe_of(dom)
# only one node is in the DOM at a time, so probe.js kept each node's HTML as it first showed it
section = lambda node: probe["html"][node]
# Floating boxes at 900, 1366, 1920 and 2400px, in every diff view (every commit open, every hidden line shown).
alone = lambda b, boxes: not [o for o in boxes if o is not b and o["diffset"] == b["diffset"] and abs(o["top"] - b["top"]) < 1]
rows_of = lambda boxes: [r for r in ([o for o in boxes if o["diffset"] == b["diffset"] and abs(o["top"] - b["top"]) < 1] for b in boxes) if len(r) > 1]
for name, d in [("1366", dom), ("1920", wide), ("900", narrow), ("2400", open(sys.argv[10]).read())]:
    L = probe_of(d)["layout"]
    boxes = L["boxes"]
    bad = lambda key: [b["id"] for b in boxes if not b[key]]
    expect(boxes and not bad("full"), f"at {name}px every row spans its file box's scrollable width: {bad('full')}")
    expect(not bad("gutter"), f"at {name}px line numbers and the start of the code are in view: {bad('gutter')}")
    expect(L["docScroll"] <= L["vw"], f"at {name}px the page does not scroll sideways: {L['docScroll']} > {L['vw']}")
    # fits or scrolls: a box's code area scrolls when its lines are wider, so nothing is clipped without a scroll bar; a box prefers at most 122ch + gutters
    expect(not [b["id"] for b in boxes if not b["inFile"] or b["overflow"] not in ("auto", "scroll")], f"at {name}px a code area is clipped or not scrollable")
    expect(all(abs(b["basis"] - b["w"] * b["ch"]) < 1 and b["w"] <= layout.MAX + layout.GUTTER for b in boxes), f"at {name}px a box's width is its --w, at most 122ch + gutters")
    expect(all(b["notesIn"] for b in boxes), f"at {name}px a note or move tag is inside its box: {[b['id'] for b in boxes if not b['notesIn']]}")
    # a box alone in its row shows a line of 120 characters in full; a box beside another may scroll (the line is then past its bar)
    sole = [b for b in boxes if alone(b, boxes) and b["longest"] <= 120]
    if name != "900":
        expect(not [b["id"] for b in sole if b["scrolls"]], f"at {name}px no box alone in its row scrolls its lines of 120 characters or fewer: {[b['id'] for b in sole if b['scrolls']]}")
        expect(120 in [b["longest"] for b in sole], "the example has a 120-character line in a box alone in its row")
        expect(not [b["id"] for b in sole if not b["clear"]], f"at {name}px no line or hunk label is cut off or under its + button in a box alone in its row")
    else:
        expect([b for b in boxes if b["scrolls"] and b["longest"] == 120], "at 900px the 120-character lines scroll")
    shared = rows_of(boxes)
    if name == "1920":
        expect(shared, "at 1920px at least two boxes share a row")
        expect(any(len({round(b["height"]) for b in r}) > 1 for r in shared), "boxes in a row keep their own height")
    if name == "900":
        expect(not shared, f"at 900px every box has a row to itself: {[[b['id'] for b in r] for r in shared]}")
    # every ribbon starts on its moved-from rows' box and its arrow ends on its moved-to rows' box (A1's three moves, and its commits')
    ribbons = L["ribbons"]
    expect(sum(r["diffset"] == "A1-all" for r in ribbons) == 3, f"at {name}px A1's three ribbons are drawn: {ribbons}")
    expect(all(r["from"] and r["to"] for r in ribbons), f"at {name}px a ribbon end is off its rows' box: {[r for r in ribbons if not (r['from'] and r['to'])]}")
    wrong = [r["gradient"] for r in ribbons if not r["gradient"]["ok"]]
    expect(not wrong, f"at {name}px each ribbon's gradient runs from the removed colour at its source to the added colour at its destination: {wrong}")
    # the route: a pair beside each other is in one row (the row break), and its ribbon leaves the facing edges; any other pair leaves both left edges
    expect(all(r["sameRow"] or not r["beside"] for r in ribbons), f"at {name}px no pair is split across rows and columns: {[r for r in ribbons if r['beside'] and not r['sameRow']]}")
    want = lambda r: (("right", "left") if r["east"] else ("left", "right")) if r["sameRow"] and r["beside"] else ("left", "left")
    expect(all(tuple(r["edges"]) == want(r) for r in ribbons), f"at {name}px each ribbon leaves the edges that face its pair, or the left edges through the gutter: {[(r['edges'], want(r)) for r in ribbons if tuple(r['edges']) != want(r)]}")
    if name == "900":
        expect(any(not r["sameRow"] for r in ribbons) and not any(r["beside"] for r in ribbons), "at 900px moved pairs are in different rows, and their ribbons go through the gutter")
    else:
        expect(all(r["beside"] and r["sameRow"] for r in ribbons), f"at {name}px every moved pair sits side by side, its ribbon across the gap: {[r for r in ribbons if not (r['beside'] and r['sameRow'])]}")
# The layout fixture: tiny files share rows (not at 900; two at 1366, three at 1920); the 200- and 600-character lines scroll in their own boxes,
# which never prefer more than 122ch + gutters; the tiny boxes never scroll; the page never scrolls sideways.
for w in (900, 1366, 1920):
    T = json.loads(html.unescape(re.search(r'<pre id="tiny">(.*?)</pre>', open(f"{sys.argv[9]}/tiny-{w}.html").read()).group(1)))
    box = {b["path"]: b for b in T["boxes"] if b["diffset"] == "T1-all"}
    expect(len(box) == 14 and T["docScroll"] <= T["vw"], f"at {w}px the fixture's 14 boxes are in the page, which does not scroll sideways: {len(box)} {T['docScroll']} > {T['vw']}")
    wd = box["tiny/wide.py"]  # alone in its row at 1920px it grows wide enough to show its 200-character line whole, else it scrolls
    expect(wd["scrolls"] == (wd["width"] < (wd["longest"] + layout.GUTTER) * wd["ch"]) and box["tiny/oneline.txt"]["scrolls"] and box["tiny/oneline.txt"]["longest"] == 600, f"at {w}px the long lines scroll in their own boxes unless the box is wide enough")
    expect(not [p for p, b in box.items() if p.startswith("tiny/t") and b["scrolls"]], f"at {w}px the tiny files do not scroll")
    expect(all(b["w"] <= layout.MAX + layout.GUTTER and abs(b["basis"] - b["w"] * b["ch"]) < 1 for b in box.values()), f"at {w}px no box prefers more than 122ch + gutters")
    expect(box["tiny/t01.py"]["w"] == layout.MIN + layout.GUTTER and box["tiny/wide.py"]["w"] == layout.MAX + layout.GUTTER, "a tiny file prefers the minimum width, the file with a 200-character line the maximum")
    shared = rows_of(list(box.values()))
    expect(bool(shared) == (w > 900) and (w < 1920 or any(len(r) > 2 for r in shared)), f"at {w}px tiny files share rows only when the width allows: {[[b['id'] for b in r] for r in shared]}")
    expect(not [b for b in box.values() if b["right"] > T["vw"]], f"at {w}px no box reaches past the window")
# Ribbons are drawn behind the boxes: over the text of every code row (ribbons made hittable) the topmost element is the row's own, never a
# ribbon. In M1 a ribbon does reach a box that is not its own (from 1366px; at 900px the ribbons stay in the gutter), so the check is not vacuous.
for w in (900, 1366, 1920, 2400):
    U = json.loads(html.unescape(re.search(r'<pre id="under"[^>]*>(.*?)</pre>', open(f"{sys.argv[9]}/under-{w}.html").read()).group(1)))["nodes"]
    for node, u in U.items():
        expect(u["rows"] > 20 and not u["covered"], f"at {w}px nothing but its own row is painted over the code of {node} ({u['rows']} rows): {u['covered'][:3]}")
    expect(w == 900 or any(U["M1"]["inTheWay"]), f"at {w}px a ribbon in M1 reaches a box that is not its own: {U['M1']['inTheWay']}")
    for node, u in U.items():
        wrong = [g for g in u["gradients"] if not g["ok"]]
        expect(u["gradients"] and not wrong, f"at {w}px each ribbon's gradient in {node} runs from the removed colour at its source to the added colour at its destination: {wrong}")
        expect(all(e["ok"] for e in u["ends"]), f"at {w}px both ends of each ribbon in {node} hold the same moved lines: {u['ends']}")
    expect([9, 11] in [e["spans"] for e in U["S1"]["ends"]], f"at {w}px the block that gained two lines on its way to delta.py is one ribbon, 9 rows to 11: {U['S1']['ends']}")
    said = [t for t in U["S1"]["tags"] if "indented" in t]
    expect(len(said) == 2 and "beta.py, indented more" in said[0] and "hub.py, indented more" in said[1], f"at {w}px both tags of the block that went into a class, and no others, say it is indented more: {U['S1']['tags']}")
    for node, u in U.items():  # a box that starts a row is 16px below the one above, moved pair or not
        rows = [(t, b) for t, b in zip(u["tops"], u["bottoms"])]
        gaps = [t - max(b for _, b in rows[:k]) for k, (t, _) in enumerate(rows) if k and t > max(t2 for t2, _ in rows[:k])]
        expect(gaps and all(abs(g - 16) <= 1 for g in gaps), f"at {w}px rows of boxes in {node} are 16px apart: {gaps}")
    expect(U["M1"]["behind"] == (2 if w > 900 else 0), f"at {w}px M1 dots the two arrows that pass behind a box, a to common and b to common (both in the right column), and none at 900px, one column: {U['M1']['behind']}")
    tops = U["S1"]["tops"]  # the split's five boxes: the hub and its four pieces float, except in one column at 900px
    expect((len(set(tops)) < len(tops)) == (w > 900) and (w == 900 or len(set(tops)) <= 3), f"at {w}px the pieces of a split share rows unless the window is narrow: {tops}")
west = json.loads(html.unescape(re.search(r'<pre id="under"[^>]*>(.*?)</pre>', open(f"{sys.argv[9]}/under-original.html").read()).group(1)))["nodes"]["M1"]["gradients"]
expect(any(g["way"] == "west" for g in west) and all(g["ok"] for g in west), f"a ribbon running westwards has the removed colour at its source and the added colour at its destination too: {west}")
L = probe["layout"]
expect(max(L["margins"]) <= 24, f"at 1366px the side margins are at most 24px: {L['margins']}")
for node in ["A1", "A2", "B1", "C1"]:
    expect(f'id="book-{node}"' in dom, f"diagram has {node}")
# Select one: exactly one book pressed and one node section in the DOM, after load and after each click, and it is the clicked node's.
log = probe["log"]
one = lambda node: {"pressed": [f"book-{node}"], "sections": [f"node-{node}"]}
expect({k: log["initial"][k] for k in ("pressed", "sections")} == one("A1"), f"at load the first node with a branch is the only one shown and pressed: {log['initial']}")
expect(log["sameNodeAfterClickingTheSelected"], "clicking the selected book changes nothing (it is not rebuilt, not toggled off)")
# clicks on A2 twice, C1, then the pending D and E (nothing happens), then B1
want = [("A2", "A2"), ("A2", "A2"), ("C1", "C1"), ("D", "C1"), ("E", "C1"), ("B1", "B1")]
got = [(id, next(iter(s["pressed"])).removeprefix("book-")) for id, s in log["steps"]]
expect(got == want and all({k: s[k] for k in ("pressed", "sections")} == one(want[i][1]) for i, (_, s) in enumerate(log["steps"])), f"after each click one book is pressed, one node is built, and a pending book does not select: {log['steps']}")
expect(log["focusKept"] == "book-A2", "a clicked book keeps focus")
# Books with a branch are buttons in the tab order; pending ones are plain boxes with no tab stop. (Space and Enter: tests/keys.js.)
expect(log["tabStops"] == ["book-A1", "book-A2", "book-B1", "book-C1"] and all(log["tags"][t] == "BUTTON" for t in log["tabStops"]), f"the tab stops are the buttons: {log['tabStops']} {log['tags']}")
for node in ["D", "E"]:
    expect(log["tags"][f"book-{node}"] == "DIV" and re.search(rf'<div class="book pending" id="book-{node}"[^>]*>', dom), f"pending {node} is a plain pending book, not a button")
    expect(not re.search(rf'id="(node-{node}|c-{node}-|{node}-)', dom + "".join(probe["html"].values())), f"pending {node} has no section, commits or diff rows")
expect(books_of(c1_narrow)["selectedInView"] and books_of(dom)["selectedInView"], "the selected book is scrolled into view in the diagram, even when it starts off-screen at 600px")
# Each book carries its node's title, state and summary (the page-wide fit and the pending words: books_of below, and in skip/proto).
stack = data_of(sys.argv[1])["nodes"]
fit = books_of(dom)
expect(not fit["bad"], f"every book's text is inside its book: {fit['bad']}")
for n in stack:
    t = fit["texts"][n["id"]]
    expect([t["ttl"], t["sum"], t["st"]] == [n.get("title") or n.get("branch"), n.get("summary", ""), "" if n["pending"] and n.get("state") == "pending" or not n.get("state") else "agent says: " + n["state"]], f"book {n['id']} carries its title, summary and state, the state as the agent's word: {t}")
# E's state is 'pending': its book says pending once (where the hash goes) and leaves the state empty; D says pending and its state
pending = lambda node: re.search(rf'id="book-{node}"[^>]*>(<span class="id">{node}</span><code>pending</code><span class="st">(.*?)</span>)', dom)
expect(pending("E") and pending("E").group(2) == "" and pending("D").group(2) == "agent says: next", "pending books say pending once, with their state if it adds something")
expect(not re.search(r'#catalogue|id="catalogue"|type="checkbox"(?! id="vblock")|aria-checked', dom + "".join(probe["html"].values())), "the tick-box list and checkboxes are gone (a verdict's Blocking box apart)")
a1, c1 = section("A1"), section("C1")
# every file box says how wide it wants to be (layout.py, unit-tested), within the clamp
widths = re.findall(r'<div class="file"( style="--w:(\d+)ch")?', "".join(probe["html"].values()))
expect(len(widths) > 20 and all(s and layout.MIN + layout.GUTTER <= int(w) <= layout.MAX + layout.GUTTER for s, w in widths), f"every file box has --w within the clamp: {widths}")
expect(a1.count('<details id="c-A1-') == 3, "A1 groups its three commits")
expect(c1.count('<details id="c-C1-') == 2, "C1 groups its merge and its own commit, not A2's or B1's")
whole = lambda node: section(node).split(f'id="{node}-all"')[1]
expect("Amounts in mmol" in whole("B1") and "Amounts in mmol" not in whole("C1") and "example.py" in whole("C1"),
       "C1's whole diff is against the merge of A2 and B1, so it leaves out B1's change")
# C1's own commit deletes two generated files (tables.gen.txt by the .gitattributes it also deletes): in that commit's
# and C1's whole diff each is a name
# line with no rows and no button, and their lines are not in the page.
gone = [(d, path, box) for d in ["C1-all", "C1-" + re.search(r'<details id="c-C1-([0-9a-f]{12})"[^>]*><summary>(?:(?!</summary>).)*Add a drain example', c1, re.S).group(1)]
        for path in ["gen/zz.go", "tables.gen.txt"] for box in [next((b for b in re.split(r'(?=<div class="file")', c1.split(f'id="{d}"')[1].split('<div class="diffset')[0])
                                                                     if re.match(rf'<div class="file"[^>]*><h4>{path}<', b)), "")]]
expect(len(gone) == 4 and all(re.match(rf'<div class="file"[^>]*><h4>{path}<em>deleted</em><em>generated</em></h4>', box) and "row" not in box
                              and "show-gen" not in box for _, path, box in gone), f"C1's deleted generated files are bare name lines: {gone}")
for cls in ['row d"', 'row a"', 'row m d"', 'row m a"']:
    expect(f'class="{cls}' in a1, f"A1 has class {cls}")
expect(len(re.findall(r'class="ribbon" data-rows="[^"]*" fill="url\(#rg-A1-all-\d\)"', a1)) == 3, "A1's three moves are drawn as ribbons")
expect('style="stop-color:var(--del-bg)"' in a1 and 'style="stop-color:var(--add-bg)"' in a1, "ribbons run from the removed colour to the added colour")
expect(not re.search(r"8a4dff|c3a2ff|b388ff|purple|--mov", dom, re.I), "no purple move colour")
expect("kryptonite constant moves" in a1 and "named the old location" in a1, "notes attach to their lines")
expect("Notes on lines outside this diff" in section("A2"), "a note off the diff is still shown")
c = probe["colours"]
expect(c["movedFrom"] == c["removed"] != c["movedTo"] == c["added"], f"moved lines use the removed and added colours: {c}")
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
commits = r["commits"]
expect(commits["hidden"] and not commits["stillHidden"], f"hidden lines inside a commit's diff open: {commits['hidden']} hidden, {commits['stillHidden']} after the clicks")
wrong = [row for row in commits["rows"] if gitread.git(sys.argv[9] + "/repo", "show", f"{row[0]}:{row[1]}").split("\n")[row[2] - 1] != row[3]]
expect(commits["rows"] and not wrong, f"a commit's hidden lines are the lines of the file at that commit: {wrong[:3]} of {len(commits['rows'])}")
# Generated files: by attribute (tables.gen.txt), by name (pixi.lock), by marker (gen/zz.go); keep.gen.txt opts out.
data = data_of(sys.argv[1])
n = next(n for n in data["nodes"] if n["id"] == "C1")
texts = [n["diff"], next(c["diff"] for c in n["commits"] if c["subject"] == "Add a drain example")]
expect(all("deleted file mode" in t and "tables raw" not in t and "Code generated by foo" not in t for t in texts), "deleted generated files' lines are not in the page")
b1 = next(n for n in data["nodes"] if n["id"] == "B1")
expect(b1["generated"] == ["gen/zz.go", "pixi.lock", "tables.gen.txt"] and "keep.gen.txt" in b1["files"],
       f"B1's generated files, and keep.gen.txt, which .gitattributes opts out: {b1['generated']} {list(b1['files'])}")
embedded = list(data["blobs"].values())
expect(gitread.git(sys.argv[9] + "/repo", "cat-file", "blob", b1["files"]["keep.gen.txt"]) in embedded, "keep.gen.txt's text is embedded")
expect(not [t for t in embedded if "tables raw" in t or "Code generated by foo" in t], "generated files' text is not embedded")
gb1 = whole("B1")
expect(gb1.count("<em>generated</em>") == 3 and "3 generated files hidden" in section("B1"), "B1 folds its three generated files and says so")
expect("row m" not in gb1 and 'class="ribbon"' not in gb1, "alpha.py's header moving into a generated file is not drawn as a move")
heads = {h.split("<")[0]: h for h in re.findall(r'<div class="file"[^>]*><h4>(.*?)</h4>', gb1, re.S)}
expect([p for p, h in heads.items() if "inside" in h] == ["tables.gen.txt"] and "</span> 1 note, 1 move inside" in heads["tables.gen.txt"], f"a folded generated file says how many notes and moves are in it: {heads}")
expect(re.findall(r'<span class="tag">(.*?)</span>', gb1) == ["⇢ 5 lines arrive from lib/alpha.py"], "the move into the generated file is named in its box, and only there")
expect("&lt;/script&gt;&lt;b&gt;tables raw&lt;/b&gt;" in gb1 and "<b>tables raw</b>" not in dom + "".join(probe["html"].values()), "generated lines are escaped")
g = probe["generated"]
expect(g["load"] == {"hidden": True, "shown": False, "expanded": "false", "label": "Show 6 lines of generated diff"} and g["opened"]["label"].startswith("Hide")
       and not g["opened"]["hidden"] and g["opened"]["shown"] and g["opened"]["expanded"] == "true" and g["closed"] == g["load"]
       and 'banner = "</script><b>tables raw</b>"' in g["rows"], f"the button shows and hides a generated file's diff: {g}")
# Changed words in A2's words.py: the spans are unit-tested (line.test.js); here, what the page does with them.
words = probe["words"]
expect([w["id"] for w in words] == [f"A2-all-f2-r{i}" for i in [1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 20, 21, 23, 24, 26, 27, 29, 30, 32, 33]],
       f"row ids are unchanged: {[w['id'] for w in words]}")
# the marks reach the page on every row (line.test.js checks which words; here, that the page paints exactly those)
spans = [[s[0] for s in w["spans"]] for w in words]
expect(spans == [[], [",  # mmol/L"], ["red"], ["green"], ["1"], ["2"], ["3"], ["10"], ["20"], ["30"], [], ["4.0"], [", scale"], [], ["scale"],
                 [], [], ["old"], ["new"], [" "], ["  "], [], [], ["😁"], ["😂"]], f"changed-word spans on the page: {spans}")
strong = {"d": "rgb(232, 165, 147)", "a": "rgb(174, 216, 146)"}  # --del-word and --add-word, light theme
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
arrows = [int(probe_of(d)["out"]["arrows"]) for d in (dom, original)]
expect(arrows[0] < arrows[1], f"the greedy file order shortens A1's move arrows: {arrows[0]}px vs {arrows[1]}px in git's order")
# The stacks with a skipping edge and with node ids like toString still draw a book each (their layout is unit-tested in stack.test.js);
# all their steps are pending, so no node is built and the page says so. Their books have long titles, summaries and states (an
# unbreakable word among them): the text must stay inside each book, at 1366px and, for skip, 900px.
for name, d, books in [("skip-stack.json", skip, 4), ("proto-stack.json", proto, 3), ("skip-stack.json at 900px", skip_narrow, 4)]:
    drawn = len(re.findall(r'<div class="book pending" id="book-', d))
    expect(drawn == books and "<button" not in d.split('id="review"')[0].split('id="diagram"')[1], f"{name} draws {books} pending books, none a button: {drawn}")
    expect(not books_of(d)["bad"], f"{name}: every book's text is inside its book: {books_of(d)['bad']}")
    expect(not re.search(r'<p id="none"[^>]*hidden', d), f"{name}: with nothing to review, the page says so")
print("AntiqueSteps check ok")
PY
