#!/usr/bin/env bash
# Makes the example's made-up git repo at $1: main, then A1 -> A2 and A1 -> B1, and C1 merging A2 and B1.
# Fixed names and dates keep the commit hashes, and so the page's line ids, the same on every run.
set -euo pipefail
plot=$(realpath "$(dirname "$0")")/make_picture.py
mkdir -p "$1" && cd "$1"
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
day=1
commit() {
    git add -A
    local date
    date=$(printf '2026-01-%02dT10:00:00Z' "$day")
    GIT_AUTHOR_DATE="$date" GIT_COMMITTER_DATE="$date" git commit -qm "$1" "${@:2}"
    day=$((day + 1))
}
git init -q -b main
mkdir src tests
printf '%s\n' 'def run_reactor(feed, stop=3.0):' '    return {k: v * stop for k, v in feed.items()}' >src/reactor.py
printf '%s\n' 'KRYPTONITE_CONCENTRATION = 7.0' '' '' 'def unobtainium_feed(rate):' '    return {' '        "unobtainium": rate,' \
    '        "kryptonite": KRYPTONITE_CONCENTRATION,' '    }' '' '' 'def assert_reactor_ran(amounts):' '    assert amounts["unobtainium"] > 0' >tests/helpers.py
printf '%s\n' '# Reactor' 'Run with run_reactor(unobtainium_feed(5.0)).' 'The feed helper lives in tests/helpers.py.' 'Ask on the mailing list for help.' >README.md
mkdir lib
printf '%s\n' '# Alpha helpers.' '#' '# Each takes a level from 0 to 10.' '#' '# Nothing here is real.' '' '' '' 'ALPHA = 1' 'def kryptonite_glow(level):' '    glow = level * 2.5' '    if glow > 10.0:' '        glow = 10.0' '    return glow' '' '' \
    'def unobtainium_hum(level):' '    hum = level / 4.0  # a line of exactly 120 characters: the hum of unobtainium rises a quarter step per glow level!!!' '    return hum' >lib/alpha.py
printf '%s\n' 'BETA = 2' 'def adamantium_ring(width):' '    ring = width * 3.0' '    return ring' '' '' 'def mithril_shine(width):' '    return width + 1.0' >lib/beta.py
# 30 entries; A2's edits to lines 5 and 25 leave unchanged lines above, between and below its two hunks.
for i in $(seq -w 1 30); do echo "entry_$i = \"item $i\""; done >catalogue.py
sed -i -e '15s#.*#banner = "</script><b>not markup</b>"#' \
    -e '12s#.*#entry_12 = "item 12, a line of exactly one hundred and twenty characters, the widest a line may be in this codebase!!!!"#' catalogue.py
# A2 rewords these, one case of changed-word highlighting per block; the last line is over the 400-token limit.
big="big = [$(printf '1, %.0s' $(seq 150))"
printf '%s\n' 'tail = 1.28' '' 'colour = "red kryptonite glow"' '' 'alpha = 1' 'beta = 2' 'gamma = 3' '' 'def unobtainium_hum(level):' \
    '    return level / 4.0' '' 'speed = fast(kryptonite)' '' 'label = "<b>&amp; old</b>"' '' 'x = 1' '' "${big}0]" '' 'emoji = "😁"' >words.py
# Syntax highlighting: Julia with a #== ==# block and a triple-quoted string that A2 changes a line inside; and a file
# whose extension no highlighter knows.
printf '%s\n' '#==' 'Glow tables for kryptonite.' 'Nothing here is real.' '==#' '' 'function glow(level)  # how bright, from 0 to 10' \
    '    label = """' '    first line of the label' '    second line of the label' '    """' '    return "kryptonite"' 'end' >zeta.jl
printf '%s\n' 'glow = 1' >zz.kryptonite
printf '%s\n' '"""' 'Glows with kryptonite.' '"""' 'component Glow' '  # how bright, from 0 to 10' '  parameter level::Real = 1' \
    '  "Brightness of the glow."' '  variable glow::Real(units = "lm")' 'relations' '  glow = level' 'end' >zeta.dyad
commit "Start the reactor"

git checkout -qb feeds-a1
printf '%s\n' '# Reactor' 'Run with run_reactor(unobtainium_feed(5.0)).' 'Feeds live in src/fixtures.py.' >README.md
commit "Point the README at the new feed module"
head -n 8 tests/helpers.py >src/fixtures.py
{ echo 'from src.fixtures import unobtainium_feed'; tail -n +9 tests/helpers.py; } >tests/new && mv tests/new tests/helpers.py
commit "Move the feed fixtures into src"
# In git's file order alpha and beta sit above eta and zeta, so alpha -> zeta and beta -> eta cross.
mkdir pkg
tail -n +10 lib/alpha.py >pkg/zeta.py && head -n 9 lib/alpha.py >lib/new && mv lib/new lib/alpha.py
tail -n +2 lib/beta.py >pkg/eta.py && head -n 1 lib/beta.py >lib/new && mv lib/new lib/beta.py
commit "Move the glow and ring helpers into pkg"

git checkout -qb feeds-a2
printf '%s\n' '' '' 'def drain(amounts):' '    return {k: 0.0 for k in amounts}' >>src/reactor.py
commit "Add a drain helper"
sed -i -e '5s#.*#entry_05 = "item five"\nentry_05b = "item five b, a changed line of exactly one hundred and twenty characters, the widest a line may be here!!!"#' -e '25s#.*#entry_25 = "item twenty-five"#' catalogue.py
commit "Rename two catalogue entries"
printf '%s\n' 'tail = 1.28,  # mmol/L' '' 'colour = "green kryptonite glow"' '' 'alpha = 10' 'beta = 20' 'gamma = 30' '' \
    'def unobtainium_hum(level, scale):' '    # a new comment line' '    return level / scale' '' 'return [x for x in unobtainium_list if x.glows]' '' \
    'label = "<b>&amp; new</b>"' '' 'x  = 1' '' "${big}1]" '' 'emoji = "😂"' >words.py
commit "Reword the words file"
sed -i 's/second line of the label/second line, now brighter/' zeta.jl && printf '%s\n' 'glow = 2' >zz.kryptonite && sed -i 's/= level/= 2 * level/' zeta.dyad
commit "Brighten the glow label"

git checkout -q feeds-a1 && git checkout -qb feeds-b1
sed -i '1a\    """Amounts in mmol after `stop` hours."""' src/reactor.py
commit "Say what run_reactor returns"
# Generated files: by .gitattributes (keep.gen.txt opts back out), by name (pixi.lock) and by a marker (zz.go).
# alpha.py's header moves into tables.gen.txt, below a first line of its own (at the top it would be a licence, which never moves); it is no move of B1's, as that file is generated.
printf '%s\n' '*.gen.txt linguist-generated' 'keep.gen.txt -linguist-generated' >.gitattributes
{ echo 'banner = "</script><b>tables raw</b>"'; head -n 5 lib/alpha.py; } >tables.gen.txt && sed -i '1,5d' lib/alpha.py
printf '%s\n' 'Kept by hand, though its name says generated.' >keep.gen.txt
printf '%s\n' 'version: 6' 'packages: []' >pixi.lock
mkdir gen && printf '%s\n' '// Code generated by foo. DO NOT EDIT.' '' 'package gen' >gen/zz.go
commit "Regenerate the tables"

git checkout -q feeds-a2 && git checkout -qb feeds-c1
GIT_AUTHOR_DATE="2026-01-09T10:00:00Z" GIT_COMMITTER_DATE="2026-01-09T10:00:00Z" git merge -q --no-ff feeds-b1 -m "Merge feeds-b1 into feeds-c1"
printf '%s\n' 'from src.fixtures import unobtainium_feed' 'from src.reactor import drain, run_reactor' '' 'print(drain(run_reactor(unobtainium_feed(5.0))))' >example.py
# Deleted generated files: tables.gen.txt, generated by the .gitattributes this commit also deletes, and zz.go by its marker.
rm -r tables.gen.txt gen .gitattributes
commit "Add a drain example"

# For the layout: many tiny files, one of them with a 200-character line (it scrolls in its own box), a file of one 600-character
# line, and two files whose lines are all long (the row holds one box, so they stack).
git checkout -q main && git checkout -qb feeds-t1
mkdir tiny long
for i in $(seq -w 1 10); do printf '%s\n' "# tiny $i" "TINY_$i = $i" >tiny/t$i.py; done
{ printf '%s\n' '# one long line among short ones' 'x = 1'; printf 'y = "%s"\n' "$(printf 'long %.0s' $(seq 40))"; printf '%s\n' 'z = 2'; } >tiny/wide.py
printf 'one %.0s' $(seq 150) >tiny/oneline.txt && echo >>tiny/oneline.txt
for f in a b; do for i in $(seq 1 12); do printf 'value_%s_%s = "%s"  # all of these lines are long\n' "$f" "$i" "$(printf 'kryptonite %.0s' $(seq 6))"; done >long/$f.py; done
commit "Add many tiny files and some long lines"
git checkout -q main

# For the ribbons: three files that each move their code into one new file (M0 adds the users, M1 merges them into common.py), so a ribbon
# between two boxes has a third box in its way. The ribbon must pass behind that box, not over its code.
git checkout -q main && git checkout -qb feeds-m0
mkdir merge
for k in a b c; do { echo "# user $k"; for i in $(seq 1 9); do echo "def use_${k}_$i(x): return x * $i  # $k"; done; echo "# tail $k"; } >merge/user_$k.py; done
commit "Add two users of the same helpers"
git checkout -q -b feeds-m1
for k in a b c; do printf '%s\n' "# user $k" "# tail $k" >merge/user_$k.py; done
{ echo '"""shared"""'; for k in a b c; do for i in $(seq 1 9); do echo "def use_${k}_$i(x): return x * $i  # $k"; done; echo; done; } >merge/common.py
commit "Merge the helpers into common.py"
git checkout -q main

# One file split into four (S0 adds hub.py, S1 moves each section into its own file): the pieces are small, so they should float.
git checkout -q main && git checkout -qb feeds-s0
mkdir split
for m in alpha beta gamma delta; do echo "# section $m"; for i in $(seq 1 9); do echo "def ${m}_$i(x): return x * $i  # $m"; done; done >split/hub.py
commit "Add one hub of four sections"
git checkout -q -b feeds-s1
for m in alpha beta gamma delta; do { echo "\"\"\"$m\"\"\""; for i in $(seq 1 9); do echo "def ${m}_$i(x): return x * $i  # $m"; done; } >split/$m.py; done
sed -i -e '1s/.*/class Beta:/' -e '2,$s/^/    /' split/beta.py  # a block that is indented as a whole: a move whose tags say so
sed -i -e '6a\# checked twice' -e '6a\# and by hand' split/delta.py  # an edit inside a moved block: still one move, with more rows on its new side
for m in alpha beta gamma delta; do echo "# section $m"; done >split/hub.py  # the headers stay, so each section is its own removed run
commit "Split the hub into four files"
git checkout -q main

# Changed pictures: P0 adds three plots; P1 changes one, renames one, deletes one and adds one, and moves code, whose ribbon is below the pictures.
git checkout -q main && git checkout -qb feeds-p0
mkdir plots
"$plot" plots/glow.png 1600 900 0.5 && "$plot" plots/hum.png 640 400 0.3 && "$plot" plots/ring.png 640 400 0.9
{ echo '"""plots"""'; for i in $(seq 1 9); do echo "def plot_$i(level): return level * $i  # glow"; done; } >plots/make.py
commit "Add three plots"
git checkout -q -b feeds-p1
"$plot" plots/glow.png 1600 1000 0.8 && "$plot" plots/shine.png 640 400 0.6 && git mv plots/hum.png plots/unobtainium-hum.png && git rm -q plots/ring.png
tail -n 9 plots/make.py >plots/curves.py && echo '"""plots"""' >plots/make.py
echo 'glow' >constructor  # a name that every JavaScript object has
commit "Plot the stronger glow"
git checkout -q main
