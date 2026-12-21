---
name: diffagram
description: Use when a user wants a picture of what a refactor did to a set of things (tests, docs, features, modules, API calls), e.g. "draw what happened to the old tests" or "show which old endpoints went where". Draws three columns, REMOVED | BEFORE | AFTER, with grouped, coloured boxes, arrows from each old thing to where it went, emoji marks for what each box covers, and counts.
---

# Diffagram

A JSON spec of a refactor in, one SVG (and a PNG) out: removed things on the left, the old things in the middle, the new things on the right, arrows from each old box to where it went.

Everything is in this folder; paths below are relative to it. Needs `python3` (standard library only); `chromium` for the PNG and the browser part of `check.sh`.

| File | Use |
|---|---|
| `build.py` | `spec.json` into an SVG, and a PNG with `--png` |
| `example/` | a made-up `spec.json` using every feature, and the `example.svg` it builds |
| `check.sh` | builds the example and checks the geometry; run after changing `build.py` |

## 1. Write the spec honestly

Keep the spec outside this folder when it describes a real project. Work in this order:

1. List the old things (BEFORE): one box per file, class, page or group of tests that someone would name. Give each a `count` of the unit you are counting (tests, endpoints, pages).
2. List the new things (AFTER) the same way, counting the same way.
3. Map them: a link `[before_id, after_id]` for every old box whose content now lives in that new box. Old content that nothing has now goes in a REMOVED box, linked `[before_id, removed_id]`. An old box with no link gets a warning: it was either forgotten or belongs in REMOVED.
4. Only then mark kinds, if the boxes differ in what they cover: `yes` when the box covers the kind outright, `part` when it covers some of it or a nearby quantity. When unsure, mark `part`, not `yes`.
5. In `notes`, say how you counted (what one unit is, and why the before total need not equal after plus removed), and which marks were read from existing docs and which you judged by reading the code.

## 2. The spec

`example/spec.json` is a full one. Every field:

```json
{"title": "Foo tests: what was removed, what ran before, what runs now",
 "unit": "case",
 "columns": {"before": {"heading": "OLD", "subtitle": "by machine", "total": 42}},
 "order": {"after": "auto"},
 "groups": {"gears": {"label": "Gear shop", "description": "cuts the gears", "colour": "#4a78b5"}},
 "kinds": [{"key": "fit", "name": "Assembly", "emoji": "🔩", "meaning": "the parts fit together"}],
 "boxes": [
  {"id": "small", "column": "before", "group": "gears", "title": "Small gears", "lines": ["test_small.py"], "count": 6, "marks": {"fit": "yes"}},
  {"id": "w1", "column": "after", "title": "W1 widget", "lines": ["Small gears, painted", "test_w1.py"], "count": 5, "marks": {"fit": "part"}},
  {"id": "slow", "column": "removed", "title": "Slow run", "lines": ["covered by W1"], "count": 1}],
 "links": [["small", "w1"], ["small", "slow"]],
 "notes": ["A case is one test function."]}
```

- `title` (required): wraps to the canvas width.
- `unit`: the noun on the badges and column totals, default `case`. The plural adds an `s`, so pick a noun where that works. At most 16 characters, and a badge ("N units") may be at most half its box wide, so keep the noun short.
- `columns`: optional, per column (`removed`, `before`, `after`). `heading` replaces REMOVED / BEFORE / AFTER. The subtitle is "N units", then `, subtitle` if given; N is the sum of the column's counts unless `total` overrides it.
- `order`: `{"after": "auto"}` lets the after column be reordered to cut crossings; the default, `listed`, keeps the spec's order. The before column is always reordered to cut crossings, with each group kept together; the removed column sits level with each box's sources. When there are at most 20000 possible orders, every one is tried and the result has the fewest crossings; above that a fast heuristic can leave a few more than the fewest.
- `groups`: id to `label`, `description` and optional `colour` (`#rrggbb`; default from a palette, in order). Before boxes take their group's colour, and the groups legend sits at the bottom. With `groups` set, every before box needs a `group`; without, before boxes are all one colour and there is no legend. After boxes are green and removed boxes red.
- `kinds`: what boxes can cover, each `key`, `name`, `emoji` and `meaning`. The kinds legend goes under the title, the marks key at the bottom. With no `kinds` there is no emoji row and no legend.
- `boxes`: `id` (unique), `column`, `title`, `count` (positive integer) required; `group` (before boxes only), `lines` (0 to 3 detail lines; an after box's first line is bold), `marks` (kind key to `yes` or `part`; unmarked kinds show faint).
- `links`: `[before_id, after_id]` (an arrow in the source's group colour) or `[before_id, removed_id]` (red, dashed, to the left). A before box may have many links, and any box many incoming.
- `notes`: strings for the "Reading the diagram" block at the bottom.

Long titles and lines wrap inside their box, a word too long for a line is cut (never inside an emoji, a flag or a letter with its marks), and each column's boxes are as tall as its tallest. A field of the wrong JSON type, unknown fields, ids, groups, kinds, columns or mark values, a link from a non-before box, duplicate ids and bad counts or totals stop the build with every error listed and no SVG written.

## 3. Build

```bash
python3 build.py spec.json out.svg [--png out.png]
```

- The same spec always gives the same bytes.
- `--png` renders at 2x with headless Chromium (`$CHROMIUM`, default `chromium`). Without Chromium it fails with a message after writing the SVG.
- Look at the PNG before showing it: check the arrows read sensibly and nothing important is lost in a wrapped title.

## Self-check

`./check.sh` (from any directory) builds the example, a bare spec and 200 seeded random specs, and checks the SVG parses, matches the spec, has no overlapping boxes, no text or badge outside its box and no arrow end outside its boxes, that random specs that fail validation are refused cleanly, totals its columns right, builds the same twice, matches the committed `example/example.svg`, and that a bad spec fails. With Chromium it also checks the PNG size and that no text is wider in the browser than `build.py` estimated. It ends with `Diffagram check ok`. After changing `build.py`, rebuild `example/example.svg`.

## Pitfalls

- More than about 15 boxes in a column makes a tall picture with many crossings: merge small boxes, or draw one diagram per area.
- Keep titles short (under about 40 characters) and put detail in `lines`; wrapped titles make every box in the column taller.
- More than about 10 kinds crowds the emoji row.
- Emoji need a colour-emoji font where the PNG is rendered (e.g. Noto Color Emoji); without one they show as boxes or monochrome glyphs.
- Text widths are estimated for Helvetica-like fonts. A much wider font can still overflow; the browser check in `check.sh` shows it.
