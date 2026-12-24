#!/usr/bin/env bash
# The per-theme checks on a fresh example page: tests/themes.sh [THEME] [SHOTS_DIR]
# Builds the example stack (make_repo.sh) and runs themes.js on it: every theme, or only THEME ('' for all); with SHOTS_DIR, screenshots
# of each theme at 900 and 1366 wide, light and dark, are written there as <theme>-<width>-<scheme>.png. Needs git, Poetry (run `poetry install` once), node 22, chromium ($CHROMIUM).
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
"$here/example/make_repo.sh" "$tmp/repo" >/dev/null
cp "$here"/example/{stack,notes}.json "$tmp"
poetry -P "$here" run python "$here/build.py" "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json"
node "$here/tests/themes.js" "$tmp/index.html" ${1:+--theme "$1"} ${2:+--shots "$2"}
