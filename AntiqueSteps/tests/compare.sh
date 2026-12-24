#!/usr/bin/env bash
# Regression proof for a CSS change: does this checkout's page look exactly like the page of another commit?
#   tests/compare.sh [REF] [WIDTHS]      REF defaults to as-layout (the parent of the theme work); WIDTHS to 900,1366,1920
# Makes one example repo, builds the example and tiny stacks with REF's build.py (a temporary `git worktree add --detach`, removed at the end)
# and with this checkout's, against that same repo (make_repo.sh's commit ids differ from run to run), then for every width x light/dark x node
# compares the computed style of every element (styles.js) and the screenshot, byte for byte. The theme picker is left out (--hide '#picker').
# Exits 1 and lists what differs, else prints "identical". RENAMES="old=new,..." names what the change renamed (e.g. an svg gradient id).
# Two more knobs for differences the change makes on purpose: PARENT_SED="s#old#new#" edits the parent's built page (text it reworded);
# IGNORE="regex" skips elements whose path matches (e.g. 'book-[^>]*>span:6$' for the books' invisible .sr, not the looser 'span:6$', which also skips syntax spans). Everything else must still be identical.
# Computed style must match exactly; screenshots must match byte for byte or differ by render noise only (<= 32 of 255 per channel; needs Pillow to measure).
# About a minute per width. Needs git, Poetry (run `poetry install` once), node 22 and chromium ($CHROMIUM).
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
        poetry -P "$here" run python "$dir/build.py" "$tmp/$s.json" "$tmp/$side-$s.html" --notes "$tmp/notes.json"
        [ $side = parent ] && [ -n "${PARENT_SED:-}" ] && sed -i -e "$PARENT_SED" "$tmp/$side-$s.html"
        node "$here/tests/styles.js" "$tmp/$side-$s.html" "$tmp/out-$side/$s" --hide '#picker' --widths "$widths"
    done
done
python3 - "$tmp" "${RENAMES:-}" "${IGNORE:-}" <<'PY'
import json, os, re, sys
tmp, renames, ignore, bad, noisy, n = sys.argv[1], [r.split("=") for r in sys.argv[2].split(",") if r], sys.argv[3], [], [], 0
try:
    from PIL import Image, ImageChops
except ImportError:
    Image = None
def parent_text(text):   # RENAMES="old=new,...": names the change renamed (an svg gradient id), so the parent's side reads as the new name
    for old, new in renames:
        text = text.replace(old, new)
    return text
for s in ("stack", "tiny-stack"):
    names = sorted(f[:-5] for f in os.listdir(f"{tmp}/out-parent/{s}") if f.endswith(".json"))
    for name in names:
        n += 1
        load = lambda side, ext: open(f"{tmp}/out-{side}/{s}/{name}.{ext}", "rb").read()
        a, b = parent_text(load("parent", "json").decode()), load("here", "json").decode()
        a, b = json.loads(a), json.loads(b)
        for k in sorted(set(a["els"]) | set(b["els"])):
            sa = a["styles"][a["els"][k]] if k in a["els"] else None
            sb = b["styles"][b["els"][k]] if k in b["els"] else None
            if sa != sb and not (ignore and re.search(ignore, k)):
                bad.append(f"{s} {name}: {k}: " + ("missing in one" if sa is None or sb is None else
                           ", ".join(f"{p}: {sa.get(p)!r} -> {sb.get(p)!r}" for p in sorted(set(sa) | set(sb)) if sa.get(p) != sb.get(p))))
        pa, pb = load("parent", "png"), load("here", "png")
        if pa != pb:
            # Chromium dithers gradients and tiles tall pages differently from run to run: two screenshots of one page differ by up to 20 in a
            # channel (measured). So a difference of at most 32 is noise, listed; the computed styles above are the exact check.
            if Image is None:
                noisy.append(f"{s} {name}: the screenshots differ (Pillow is not installed, so by how much is not measured)")
                continue
            import io
            ia, ib = (Image.open(io.BytesIO(p)).convert("RGB") for p in (pa, pb))
            if ia.size != ib.size:
                bad.append(f"{s} {name}: the screenshots are {ia.size} and {ib.size}")
                continue
            px = [max(p) for p in ImageChops.difference(ia, ib).getdata() if max(p)]
            (bad if max(px) > 32 else noisy).append(f"{s} {name}: the screenshots differ in {len(px)} pixels, by at most {max(px)} of 255")
print("\n".join(bad[:40]) or f"identical: {n} pages: no element's computed style differs" + (f"; {len(noisy)} screenshots differ by render noise only (at most 32 of 255 in a channel)" if noisy else "; screenshots byte for byte"))
print(f"({len(bad)} differences)" if bad else "\n".join(noisy[:10]))
sys.exit(1 if bad else 0)
PY
