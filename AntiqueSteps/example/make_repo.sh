#!/usr/bin/env bash
# Makes the example's made-up git repo at $1: main, then A1 -> A2 and A1 -> B1, and C1 merging A2 and B1.
# Fixed names and dates keep the commit hashes, and so the page's line ids, the same on every run.
set -euo pipefail
mkdir -p "$1" && cd "$1"
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
day=1
commit() {
    git add -A
    GIT_AUTHOR_DATE="2026-01-0${day}T10:00:00Z" GIT_COMMITTER_DATE="2026-01-0${day}T10:00:00Z" git commit -qm "$1" "${@:2}"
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

git checkout -q feeds-a1 && git checkout -qb feeds-b1
sed -i '1a\    """Amounts in mmol after `stop` hours."""' src/reactor.py
commit "Say what run_reactor returns"

git checkout -q feeds-a2 && git checkout -qb feeds-c1
GIT_AUTHOR_DATE="2026-01-09T10:00:00Z" GIT_COMMITTER_DATE="2026-01-09T10:00:00Z" git merge -q --no-ff feeds-b1 -m "Merge feeds-b1 into feeds-c1"
printf '%s\n' 'from src.fixtures import unobtainium_feed' 'from src.reactor import drain, run_reactor' '' 'print(drain(run_reactor(unobtainium_feed(5.0))))' >example.py
commit "Add a drain example"
git checkout -q main
