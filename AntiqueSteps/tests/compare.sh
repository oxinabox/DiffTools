#!/usr/bin/env bash
# Regression proof for a CSS change: does this checkout's page look exactly like the page of another commit?
#   tests/compare.sh [REF] [WIDTHS]      REF defaults to as-layout (the parent of the theme work); WIDTHS to 900,1366,1920
# Makes one example repo, builds the example and tiny stacks with REF's build.py (a temporary `git worktree add --detach`, removed at the end)
# and with this checkout's, against that same repo (make_repo.sh's commit ids differ from run to run), then for every width x light/dark x node
# compares the computed style of every element (styles.js) and the screenshot, byte for byte. The theme picker is left out (--hide '#picker').
# Exits 1 and lists what differs, else prints "identical". About a minute per width. Needs git, python3, node 22 and chromium ($CHROMIUM).
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
ref=${1:-as-layout} widths=${2:-900,1366,1920}
tmp=$(mktemp -d)
trap 'git -C "$here" worktree remove --force "$tmp/parent" 2>/dev/null || true; rm -rf "$tmp"' EXIT
git -C "$here" worktree add -q --detach "$tmp/parent" "$ref"
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
"$here/example/make_repo.sh" "$tmp/repo" >/dev/null
cp "$here"/example/{stack,tiny-stack,notes}.json "$tmp"
for side in parent here; do
    dir=$tmp/parent/AntiqueSteps; [ $side = here ] && dir=$here
    for s in stack tiny-stack; do
        python3 "$dir/build.py" "$tmp/$s.json" "$tmp/$side-$s.html" --notes "$tmp/notes.json"
        node "$here/tests/styles.js" "$tmp/$side-$s.html" "$tmp/out-$side/$s" --hide '#picker' --widths "$widths"
    done
done
python3 - "$tmp" <<'PY'
import json, os, sys
tmp, bad, n = sys.argv[1], [], 0
for s in ("stack", "tiny-stack"):
    names = sorted(f[:-5] for f in os.listdir(f"{tmp}/out-parent/{s}") if f.endswith(".json"))
    for name in names:
        n += 1
        load = lambda side, ext: open(f"{tmp}/out-{side}/{s}/{name}.{ext}", "rb").read()
        a, b = (json.loads(load(side, "json")) for side in ("parent", "here"))
        for k in sorted(set(a["els"]) | set(b["els"])):
            sa = a["styles"][a["els"][k]] if k in a["els"] else None
            sb = b["styles"][b["els"][k]] if k in b["els"] else None
            if sa != sb:
                bad.append(f"{s} {name}: {k}: " + ("missing in one" if sa is None or sb is None else
                           ", ".join(f"{p}: {sa.get(p)!r} -> {sb.get(p)!r}" for p in sorted(set(sa) | set(sb)) if sa.get(p) != sb.get(p))))
        if load("parent", "png") != load("here", "png"):
            bad.append(f"{s} {name}: the screenshots differ")
print("\n".join(bad[:40]) or f"identical: {n} pages (computed style of every element, and screenshots)")
sys.exit(1 if bad else 0)
PY
