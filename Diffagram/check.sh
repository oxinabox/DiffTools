#!/usr/bin/env bash
# Self-check: builds the example and a bare spec (no removed column, kinds or groups; an unlinked box; text too long
# for its box), and checks the SVG parses, matches the spec, has no overlapping boxes or overflowing text, totals its
# columns right and builds byte-identical twice; that a bad spec fails without writing an SVG; and, with Chromium
# ($CHROMIUM), that the PNG has the right size and no text is wider in the browser than build.py estimated.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail() { echo "Diffagram check failed: $*" >&2; exit 1; }

python3 build.py example/spec.json "$tmp/example.svg"
python3 build.py example/spec.json "$tmp/again.svg"
cmp -s "$tmp/example.svg" "$tmp/again.svg" || fail "two builds of the example differ"
cmp -s "$tmp/example.svg" example/example.svg || fail "example/example.svg is out of date: rebuild it"

echo '{"title": "Kryptonite refactor with a title long enough that it has to wrap onto a second line to fit inside the width of the canvas",
 "boxes": [
  {"id": "a", "column": "before", "title": "Old kryptonite", "count": 2},
  {"id": "b", "column": "before", "title": "Old unobtainium", "lines": ["one line"], "count": 1},
  {"id": "c", "column": "before", "title": "Unlinked", "count": 1,
   "lines": ["⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️⚖️👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬👩‍🔬"]},
  {"id": "x", "column": "after", "title": "New kryptonite", "lines": ["one line"], "count": 3},
  {"id": "y", "column": "after", "title": "A title far too long for its box, which has to wrap round more than once",
   "lines": ["foo_id_bar_id_and_a_very_very_very_long_identifier_without_any_spaces_that_has_to_be_cut_up"], "count": 1}],
 "links": [["a", "x"], ["a", "y"], ["b", "x"]]}' >"$tmp/bare.json"
python3 build.py "$tmp/bare.json" "$tmp/bare.svg" 2>"$tmp/bare.err"
grep -q "before box 'c' has no link" "$tmp/bare.err" || fail "no warning for the unlinked before box: $(cat "$tmp/bare.err")"

python3 -B - example/spec.json "$tmp/example.svg" "$tmp/bare.json" "$tmp/bare.svg" <<'PY'
import itertools, json, re, sys, unicodedata
import xml.etree.ElementTree as ET
import build
SVG = "{http://www.w3.org/2000/svg}"

def expect(ok, message):
    if not ok:
        sys.exit(f"Diffagram check failed: {message}")

def split_cluster(line):
    """Whether a wrapped line starts or ends inside a character cluster: a mark, modifier or joiner cut off, or half a flag."""
    regional_runs = re.findall("[\U0001f1e6-\U0001f1ff]+", line)
    return bool(line) and (unicodedata.category(line[0]) in ("Mn", "Mc", "Me") or line[0] == "\u200d" or line.endswith("\u200d")
                           or "\ufe00" <= line[0] <= "\ufe0f" or "\U0001f3fb" <= line[0] <= "\U0001f3ff"
                           or any(len(run) % 2 for run in regional_runs))

# Long words are cut between whole clusters: variation selectors, joined emoji, flags, skin tones, and Mn, Mc and Me marks.
for word in ["⚖️" * 30, "👩‍🔬" * 20, "🇫🇷" * 30, "👍🏽" * 30, "का" * 40, "e\u0301" * 60, "a\u20dd" * 60]:
    lines = build.wrap(word, 12, "normal", 107)
    expect("".join(lines) == word and len(lines) > 1 and not any(map(split_cluster, lines)), f"wrapping {word[:4]!r}... gave {lines}")

def extent(t):
    """Left, right, top, bottom of a text, from build.py's estimated width."""
    x, y, size, width = (float(t.get(k)) for k in ("x", "y", "font-size", "data-width"))
    left = x - width / 2 if t.get("text-anchor") == "middle" else x
    return left, left + width, y - 0.8 * size, y + 0.25 * size

for spec_path, svg_path in zip(sys.argv[1::2], sys.argv[2::2]):
    spec = json.load(open(spec_path))
    root = ET.parse(svg_path).getroot()
    canvas_width = float(root.get("width"))
    kinds = [k["key"] for k in spec.get("kinds", [])]
    boxes = {g.get("data-id"): g for g in root.iter(f"{SVG}g") if g.get("class") == "box"}
    spec_boxes = {b["id"]: b for b in spec["boxes"]}
    expect(sorted(boxes) == sorted(spec_boxes), f"{svg_path}: boxes {sorted(boxes)} are not the spec's")
    arrows = [p for p in root.iter(f"{SVG}path") if p.get("class") == "arrow"]
    expect(len(arrows) == len(spec.get("links", [])), f"{svg_path}: {len(arrows)} arrows for {len(spec.get('links', []))} links")
    rects = {}
    for box_id, g in boxes.items():
        box = spec_boxes[box_id]
        x, y, w, h = (float(g.get(k)) for k in ("data-x", "data-y", "data-width", "data-height"))
        rects[box_id] = (x, y, w, h)
        expect((g.get("data-column"), int(g.get("data-count"))) == (box["column"], box["count"]), f"{box_id}: column or count")
        slots = [(s.get("data-kind"), s.get("data-mark")) for s in g.findall(f"{SVG}g[@class='slot']")]
        expect(slots == [(k, box.get("marks", {}).get(k, "none")) for k in kinds], f"{box_id}: emoji slots {slots}")
        badge = g.find(f"{SVG}g[@class='badge']")
        badge_x, badge_w = float(badge.get("data-x")), float(badge.get("data-width"))
        expect(x <= badge_x and badge_x + badge_w <= x + w, f"{box_id}: badge outside the box")
        separator = g.find(f"{SVG}line[@class='separator']")
        bottom = float(separator.get("y1")) if separator is not None else y + h
        for t in g.findall(f"{SVG}text"):  # the box's own texts; badge and emoji texts are in nested groups
            left, right, top, low = extent(t)
            expect(x <= left and right <= x + w and y <= top and low <= bottom, f"{box_id}: text {t.text!r} leaves its box")
            expect(low <= y + 9 or top >= y + 29 or right <= badge_x, f"{box_id}: text {t.text!r} runs into the badge")
    for (a, (ax, ay, aw, ah)), (b, (bx, by, bw, bh)) in itertools.combinations(rects.items(), 2):
        expect(ax + aw <= bx or bx + bw <= ax or ay + ah <= by or by + bh <= ay, f"{svg_path}: boxes {a} and {b} overlap")
    before = {(x, w, h) for b, (x, _, w, h) in rects.items() if spec_boxes[b]["column"] == "before"}
    expect(len(before) == 1, f"{svg_path}: before boxes differ in x, width or height: {before}")
    subtitles = {}  # column -> its first subtitle line
    for g in root.iter(f"{SVG}g"):
        if g.get("class") == "subtitle":
            subtitles.setdefault(g.get("data-column"), g)
    for column, g in subtitles.items():
        total = int(g.get("data-total"))
        counted = sum(b["count"] for b in spec["boxes"] if b["column"] == column)
        expect(total == counted and g.find(f"{SVG}text").text.startswith(f"{total} "),
               f"{svg_path}: {column} heading says {total}, its boxes count {counted}")
    for t in root.iter(f"{SVG}text"):
        if t.get("data-width"):
            left, right, _, _ = extent(t)
            expect(0 <= left and right <= canvas_width, f"{svg_path}: text {t.text!r} leaves the canvas")
        expect(not split_cluster(t.text or ""), f"{svg_path}: wrapping split an emoji sequence at {t.text!r}")
PY

python3 -c 'import json, sys; s = json.load(open(sys.argv[1])); s["links"].append(["kryptonite", s["boxes"][-1]["id"]]); json.dump(s, open(sys.argv[2], "w"))' \
    example/spec.json "$tmp/bad.json"
if python3 build.py "$tmp/bad.json" "$tmp/bad.svg" 2>"$tmp/bad.err"; then fail "a link to an unknown id built"; fi
grep -q "unknown box ids \['kryptonite'\]" "$tmp/bad.err" || fail "no message for the unknown id: $(cat "$tmp/bad.err")"
[ ! -e "$tmp/bad.svg" ] || fail "a bad spec wrote an SVG"
# Wrong types anywhere in the spec are listed as errors, not a traceback or a broken SVG.
python3 - example/spec.json "$tmp" <<'PY'
import json, subprocess, sys
breaks = {
    "columns is a list": lambda s: s.update(columns=[]),
    "notes is an object": lambda s: s.update(notes={"shown": "lost"}),
    "total is markup": lambda s: s["columns"]["before"].update(total='1"/><script'),
    "heading is a number": lambda s: s["columns"]["after"].update(heading=1),
    "colour is a number": lambda s: s["groups"]["gears"].update(colour=1),
    "kind is a string": lambda s: s["kinds"].__setitem__(0, "fit"),
    "marks is a list": lambda s: s["boxes"][0].update(marks=[]),
    "id is a list": lambda s: s["boxes"][0].update(id=["kryptonite"]),
    "group is a list": lambda s: s["boxes"][0].update(group=["gears"]),
    "link end is a list": lambda s: s["links"].__setitem__(0, [["kryptonite"], "w1"]),
}
for name, change in breaks.items():
    spec = json.load(open(sys.argv[1]))
    change(spec)
    json.dump(spec, open(f"{sys.argv[2]}/typed.json", "w"))
    run = subprocess.run([sys.executable, "build.py", f"{sys.argv[2]}/typed.json", f"{sys.argv[2]}/typed.svg"], capture_output=True, text=True)
    if run.returncode != 1 or "error:" not in run.stderr or "Traceback" in run.stderr:
        sys.exit(f"Diffagram check failed: when {name}, the build gave exit {run.returncode} and {run.stderr!r}")
PY
[ ! -e "$tmp/typed.svg" ] || fail "a spec with a wrong type wrote an SVG"

if command -v "${CHROMIUM:-chromium}" >/dev/null; then
    python3 build.py example/spec.json "$tmp/example.svg" --png "$tmp/example.png"
    python3 - "$tmp/example.svg" "$tmp/example.png" <<'PY'
import re, struct, sys
width, height = map(int, re.search(r'<svg [^>]*width="(\d+)" height="(\d+)"', open(sys.argv[1]).read()).groups())
png = struct.unpack(">II", open(sys.argv[2], "rb").read()[16:24])
if png != (2 * width, 2 * height):
    sys.exit(f"Diffagram check failed: PNG is {png}, expected twice the SVG's {width} x {height}")
PY
    for name in example bare; do
        { echo '<!doctype html><body style="margin:0">'; cat "$tmp/$name.svg"
          echo '<script>document.body.dataset.wide = JSON.stringify([...document.querySelectorAll("text[data-width]")]
            .filter(t => t.getComputedTextLength() > +t.dataset.width).map(t => [t.textContent, t.getComputedTextLength(), +t.dataset.width]))</script>'
        } >"$tmp/$name.html"
        "${CHROMIUM:-chromium}" --headless --disable-gpu --dump-dom "file://$tmp/$name.html" 2>/dev/null >"$tmp/$name.dom"
        grep -q 'data-wide="\[\]"' "$tmp/$name.dom" || fail "in $name, text wider in Chromium than estimated: $(grep -o 'data-wide="[^"]*"' "$tmp/$name.dom")"
    done
else
    echo "Diffagram check: PNG and browser text widths skipped (no ${CHROMIUM:-chromium})"
fi
echo "Diffagram check ok"
