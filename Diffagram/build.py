#!/usr/bin/env python3
"""Draw a refactor as three columns, REMOVED | BEFORE | AFTER, from a JSON spec (see SKILL.md).

    build.py spec.json out.svg [--png out.png]
"""

import argparse
import itertools
import json
import math
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from html import escape
from pathlib import Path

COLUMNS = ("removed", "before", "after")
DEFAULT_HEADINGS = {"removed": "REMOVED", "before": "BEFORE", "after": "AFTER"}
TOP_FIELDS = {"title", "unit", "columns", "groups", "kinds", "boxes", "links", "notes", "order"}
BOX_FIELDS = {"id", "column", "group", "title", "lines", "count", "marks"}
MARKS = ("yes", "part")

MARGIN = 30  # px
COLUMN_WIDTH = {"removed": 330, "before": 440, "after": 380}  # px
GAP_LEFT_OF_BEFORE = 140  # px, room for the arrows to the removed column
GAP_RIGHT_OF_BEFORE = 220  # px, room for the arrows to the after column
BOX_GAP = 20  # px, between boxes in a column
GROUP_GAP = 22  # px, extra between groups of before boxes
REMOVED_GAP = 14  # px, least gap between removed boxes
PAD_LEFT, PAD_RIGHT = 20, 12  # px, text inset inside a box (the left one clears the colour stripe)
MARKS_ROW = 38  # px, height of the emoji row at the bottom of a box
ARROW_SPREAD = 7  # px, between arrow ends that meet the same box, less if they would not fit
ARROW_INSET = 8  # px, least distance from an arrow end to its box's top or bottom
EXHAUSTIVE_LIMIT = 20000  # orders; at most this many, every order is tried

INK, GREY = "#1d1d1f", "#555"
FONT = "Helvetica, Arial, sans-serif"
EMOJI_FONT = "Noto Color Emoji, Apple Color Emoji, Segoe UI Emoji, sans-serif"
PALETTE = ["#4a78b5", "#c9892b", "#7a5fc4", "#c4568e", "#2a9d8f", "#6b7f94", "#8a6d3b", "#5b8c2a"]  # group colours, in order
AFTER_COLOUR, REMOVED_COLOUR, UNGROUPED_COLOUR = "#3d8f4f", "#c0392b", "#4a78b5"

NARROW, WIDE = set("fijlrt.,:;'|!()[] "), set("mwMW@%")
JSON_TYPE = {dict: "an object", list: "a list", str: "a string"}
ZERO_WIDTH_JOINER = "\u200d"


def measure(s, size, weight="normal"):
    """Estimated width in px, on the generous side for Helvetica-like fonts so wrapped text never runs over."""
    em = sum(1.25 if ord(c) > 0x2000 else 0.32 if c in NARROW else 0.92 if c in WIDE else 0.72 if c.isupper() else 0.58
             for c in s)
    return em * size * (1.08 if weight == "bold" else 1)


def can_cut(word, n):
    """Whether word can be cut before word[n] without splitting a character from its marks and modifiers, an emoji
    joined with U+200D, or a flag (a pair of regional indicators)."""
    c = word[n]
    regional = sum(1 for _ in itertools.takewhile(is_regional_indicator, reversed(word[:n])))
    return not (word[n - 1] == ZERO_WIDTH_JOINER or c == ZERO_WIDTH_JOINER or unicodedata.category(c) in ("Mn", "Mc", "Me")
                or "\ufe00" <= c <= "\ufe0f" or "\U0001f3fb" <= c <= "\U0001f3ff" or "\U000e0020" <= c <= "\U000e007f"
                or (is_regional_indicator(c) and regional % 2 == 1))


def is_regional_indicator(c):
    return "\U0001f1e6" <= c <= "\U0001f1ff"


def wrap(s, size, weight, width):
    lines = []
    for word in s.split():
        while measure(word, size, weight) > width:  # a word too long for a line is cut
            cuts = [n for n in range(1, len(word)) if can_cut(word, n)]
            if not cuts:
                break
            cut = next((n for n in reversed(cuts) if measure(word[:n], size, weight) <= width), cuts[0])
            lines.append(word[:cut])
            word = word[cut:]
        if lines and measure(lines[-1] + " " + word, size, weight) <= width:
            lines[-1] += " " + word
        else:
            lines.append(word)
    return lines or [""]


def mean(values):
    return sum(values) / len(values) if values else math.inf


def plural(unit, n):
    return f"{n} {unit}" + ("" if n == 1 else "s")


def tint(colour):
    return "#" + "".join(f"{round(c + (255 - c) * 0.86):02x}" for c in (int(colour[i:i + 2], 16) for i in (1, 3, 5)))


def validate(spec):
    """Returns (errors, warnings) as lists of messages."""
    if not isinstance(spec, dict):
        return ["the spec must be a JSON object"], []
    errors = [f"unknown top-level field {k!r}" for k in spec if k not in TOP_FIELDS]
    warnings = []
    if not isinstance(spec.get("title"), str):
        errors.append("'title' must be a string")
    shapes = {"unit": str, "columns": dict, "groups": dict, "kinds": list, "boxes": list, "links": list, "notes": list, "order": dict}
    errors += [f"{k!r} must be {JSON_TYPE[t]}" for k, t in shapes.items() if k in spec and not isinstance(spec[k], t)]
    if isinstance(spec.get("unit"), str) and len(spec["unit"]) > 16:
        errors.append(f"'unit' {spec['unit']!r} is over 16 characters; badges need a short noun")
    if errors:  # the checks below rely on these shapes
        return errors, warnings
    inner = ([(f"columns.{k}", v) for k, v in spec.get("columns", {}).items()]
             + [(f"groups.{k}", v) for k, v in spec.get("groups", {}).items()]
             + [(f"kinds[{i}]", v) for i, v in enumerate(spec.get("kinds", []))]
             + [(f"boxes[{i}]", v) for i, v in enumerate(spec.get("boxes", []))])
    errors += [f"{where} must be an object" for where, value in inner if not isinstance(value, dict)]
    if errors:
        return errors, warnings
    for column, fields in spec.get("columns", {}).items():
        if column not in COLUMNS:
            errors.append(f"unknown column {column!r} in 'columns'; columns are {COLUMNS}")
        else:
            errors += [f"unknown field {k!r} in columns.{column}" for k in fields if k not in ("heading", "subtitle", "total")]
            errors += [f"columns.{column}.{k} must be a string" for k in ("heading", "subtitle")
                       if k in fields and not isinstance(fields[k], str)]
            total = fields.get("total", 0)
            if not isinstance(total, int) or isinstance(total, bool) or total < 0:
                errors.append(f"columns.{column}.total is {total!r}; it must be a whole number, 0 or more")
    groups = spec.get("groups", {})
    for group, fields in groups.items():
        errors += [f"unknown field {k!r} in groups.{group}" for k in fields if k not in ("label", "description", "colour")]
        errors += [f"groups.{group}.{k} must be a string" for k in ("label", "description") if not isinstance(fields.get(k, ""), str)]
        if "colour" in fields and not (isinstance(fields["colour"], str) and re.fullmatch(r"#[0-9a-fA-F]{6}", fields["colour"])):
            errors.append(f"groups.{group}.colour {fields['colour']!r} is not #rrggbb")
    kind_keys = []
    for kind in spec.get("kinds", []):
        errors += [f"unknown field {k!r} in kind {kind.get('key')!r}" for k in kind if k not in ("key", "name", "emoji", "meaning")]
        if not isinstance(kind.get("meaning", ""), str):
            errors.append(f"kind {kind.get('key')!r}: 'meaning' must be a string")
        if not all(isinstance(kind.get(k), str) for k in ("key", "name", "emoji")):
            errors.append(f"kind {kind} needs string 'key', 'name' and 'emoji'")
        elif kind["key"] in kind_keys:
            errors.append(f"duplicate kind key {kind['key']!r}")
        kind_keys.append(kind.get("key"))
    columns = {}  # box id -> column
    for i, box in enumerate(spec.get("boxes", [])):
        name = box.get("id", f"boxes[{i}]")
        errors += [f"unknown field {k!r} in box {name!r}" for k in box if k not in BOX_FIELDS]
        if not isinstance(box.get("id"), str):
            errors.append(f"box boxes[{i}] needs a string 'id'")
            continue
        if name in columns:
            errors.append(f"duplicate box id {name!r}")
        column = box.get("column")
        if column not in COLUMNS:
            errors.append(f"box {name!r} has unknown column {column!r}; columns are {COLUMNS}")
        group = box.get("group")
        if group is not None and not (isinstance(group, str) and group in groups):
            errors.append(f"box {name!r} has unknown group {group!r}")
        elif group is not None and column != "before":
            errors.append(f"box {name!r}: only before boxes have a group")
        elif group is None and groups and column == "before":
            errors.append(f"before box {name!r} has no group; with 'groups' set, every before box needs one")
        if not isinstance(box.get("title"), str):
            errors.append(f"box {name!r} needs a string 'title'")
        count = box.get("count")
        if not isinstance(count, int) or isinstance(count, bool) or count < 1:
            errors.append(f"box {name!r} has count {count!r}; it must be a positive integer")
        elif column in COLUMNS and measure(plural(spec.get("unit", "case"), count), 11.5, "bold") + 14 > COLUMN_WIDTH[column] / 2:
            errors.append(f"box {name!r}: its badge {plural(spec.get('unit', 'case'), count)!r} is over half the box wide; "
                          "use a shorter unit")
        lines = box.get("lines", [])
        if not isinstance(lines, list) or len(lines) > 3 or not all(isinstance(line, str) for line in lines):
            errors.append(f"box {name!r}: 'lines' must be a list of at most 3 strings")
        marks = box.get("marks", {})
        if not isinstance(marks, dict):
            errors.append(f"box {name!r}: 'marks' must be an object")
            marks = {}
        for key, mark in marks.items():
            if key not in kind_keys:
                errors.append(f"box {name!r} marks unknown kind {key!r}")
            if mark not in MARKS:
                errors.append(f"box {name!r} marks {key!r} as {mark!r}; marks are {MARKS}")
        columns[name] = column
    if "before" not in columns.values():
        errors.append("there are no before boxes")
    seen = set()
    for link in spec.get("links", []):
        if not (isinstance(link, list) and len(link) == 2 and all(isinstance(i, str) for i in link)):
            errors.append(f"link {link!r} must be [before_id, after_or_removed_id]")
            continue
        unknown = [i for i in link if i not in columns]
        if unknown:
            errors.append(f"link {link} names unknown box ids {unknown}")
        elif columns[link[0]] != "before":
            errors.append(f"link {link} starts at {columns[link[0]]} box {link[0]!r}; links start at before boxes")
        elif columns[link[1]] == "before":
            errors.append(f"link {link} ends at a before box; links end at after or removed boxes")
        if tuple(link) in seen:
            errors.append(f"duplicate link {link}")
        seen.add(tuple(link))
    sources = {link[0] for link in seen}
    warnings += [f"before box {b!r} has no link" for b, c in columns.items() if c == "before" and b not in sources]
    for column, how in spec.get("order", {}).items():
        if column != "after" or how not in ("auto", "listed"):
            errors.append(f"order {column!r}: {how!r} is not supported; only \"order\": {{\"after\": \"auto\"}} or \"listed\"")
    if not all(isinstance(note, str) for note in spec.get("notes", [])):
        errors.append("'notes' must be a list of strings")
    return errors, warnings


def crossings(pairs):
    return sum(1 for (a1, b1), (a2, b2) in itertools.combinations(pairs, 2) if (a1 - a2) * (b1 - b2) < 0)


def arrange(blocks, after, removed, links, auto_after):
    """Order the before boxes, each block (group) kept together, and the after boxes if auto, for few arrow crossings.

    Small diagrams try every order and get the fewest. Larger ones use barycentre sweeps, then adjacent swaps while any
    swap helps, which can leave a few crossings more than the fewest. Ties keep the spec order, so it is deterministic.
    """
    to_after = [(a, b) for a, b in links if b in after]
    to_removed = [(a, b) for a, b in links if b in removed]

    def cost(blocks, after):
        rank = {b: i for i, b in enumerate(itertools.chain(*blocks))}
        after_rank = {b: i for i, b in enumerate(after)}
        removed_order = sorted(removed, key=lambda r: mean([rank[a] for a, t in to_removed if t == r]))
        removed_rank = {b: i for i, b in enumerate(removed_order)}
        return (crossings([(rank[a], after_rank[b]) for a, b in to_after])
                + crossings([(rank[a], removed_rank[b]) for a, b in to_removed]))

    orders = (math.factorial(len(blocks)) * math.prod(math.factorial(len(block)) for block in blocks)
              * (math.factorial(len(after)) if auto_after else 1))
    if orders <= EXHAUSTIVE_LIMIT:
        every = (([list(block) for block in insides], list(after_order))
                 for block_order in itertools.permutations(blocks)
                 for insides in itertools.product(*map(itertools.permutations, block_order))
                 for after_order in (itertools.permutations(after) if auto_after else [after]))
        return min(every, key=lambda candidate: cost(*candidate))

    best = (cost(blocks, after), blocks, after)
    for _ in range(4):
        after_rank = {b: i for i, b in enumerate(after)}
        centre = {a: mean([after_rank[b] for s, b in to_after if s == a]) for a in itertools.chain(*blocks)}
        blocks = sorted((sorted(block, key=centre.get) for block in blocks),
                        key=lambda block: mean([centre[a] for a in block if centre[a] < math.inf]))
        if auto_after:
            rank = {b: i for i, b in enumerate(itertools.chain(*blocks))}
            after = sorted(after, key=lambda b: mean([rank[a] for a, t in to_after if t == b]))
        if cost(blocks, after) < best[0]:
            best = (cost(blocks, after), blocks, after)

    def neighbours(blocks, after):
        for i, block in enumerate(blocks):
            for j in range(len(block) - 1):
                yield blocks[:i] + [block[:j] + [block[j + 1], block[j]] + block[j + 2:]] + blocks[i + 1:], after
        for i in range(len(blocks) - 1):
            yield blocks[:i] + [blocks[i + 1], blocks[i]] + blocks[i + 2:], after
        for j in range(len(after) - 1 if auto_after else 0):
            yield blocks, after[:j] + [after[j + 1], after[j]] + after[j + 2:]

    score, blocks, after = best
    improved = True
    while improved:
        improved = False
        for candidate in neighbours(blocks, after):
            if cost(*candidate) < score:
                score, (blocks, after), improved = cost(*candidate), candidate, True
                break
    return blocks, after


def text(out, x, y, s, size, weight="normal", fill=INK, anchor="start", css_class=None):
    attribute = f' class="{css_class}"' if css_class else ""
    out.append(f'<text{attribute} x="{x:.1f}" y="{y:.1f}" font-size="{size}" font-weight="{weight}" fill="{fill}" '
               f'text-anchor="{anchor}" data-width="{measure(s, size, weight):.1f}">{escape(s)}</text>')


def emoji_slot(out, cx, cy, emoji, mark, stroke, size=26):
    if mark == "yes":
        out.append(f'<rect x="{cx - size / 2:.1f}" y="{cy - 13:.1f}" width="{size:.1f}" height="26" rx="8" fill="#fff" '
                   f'stroke="{stroke}" stroke-width="1.8"/>')
    elif mark == "part":
        out.append(f'<rect x="{cx - size / 2:.1f}" y="{cy - 13:.1f}" width="{size:.1f}" height="26" rx="8" fill="#fff" '
                   f'fill-opacity=".5" stroke="{stroke}" stroke-width="1.6" stroke-dasharray="3 2.5"/>')
    out.append(f'<text x="{cx:.1f}" y="{cy + 6:.1f}" font-size="16" text-anchor="middle" opacity="{1 if mark else 0.16}" '
               f'font-family="{EMOJI_FONT}">{escape(emoji)}</text>')


def box_text(box, width, unit, bold_first):
    """Wrapped title and detail lines, badge label and width, and the height the text needs."""
    label = plural(unit, box["count"])
    badge_width = measure(label, 11.5, "bold") + 14
    titles = wrap(box["title"], 14.5, "bold", width - PAD_LEFT - PAD_RIGHT - badge_width - 8)
    details = []
    for i, line in enumerate(box.get("lines", [])):
        weight = "bold" if bold_first and i == 0 else "normal"
        details += [(part, weight) for part in wrap(line, 12, weight, width - PAD_LEFT - PAD_RIGHT)]
    last_baseline = 24 + 18 * (len(titles) - 1) + (20 + 15 * (len(details) - 1) if details else 0)
    return titles, details, label, badge_width, last_baseline + 7


def draw_box(out, box, x, y, width, height, stroke, layout, kinds):
    titles, details, label, badge_width, _ = layout
    out.append(f'<g class="box" data-id="{escape(box["id"])}" data-column="{box["column"]}" data-count="{box["count"]}" '
               f'data-x="{x}" data-y="{y:.1f}" data-width="{width}" data-height="{height}">')
    out.append(f'<rect x="{x}" y="{y:.1f}" width="{width}" height="{height}" rx="8" fill="{tint(stroke)}" stroke="{stroke}" '
               'stroke-width="1.8"/>')
    out.append(f'<rect x="{x}" y="{y:.1f}" width="7" height="{height}" rx="3" fill="{stroke}"/>')
    for i, line in enumerate(titles):
        text(out, x + PAD_LEFT, y + 24 + 18 * i, line, 14.5, "bold", css_class="title")
    top = y + 24 + 18 * (len(titles) - 1) + 20
    for i, (line, weight) in enumerate(details):
        text(out, x + PAD_LEFT, top + 15 * i, line, 12, weight, INK if weight == "bold" else GREY, css_class="line")
    badge_x = x + width - PAD_RIGHT - badge_width
    out.append(f'<g class="badge" data-x="{badge_x:.1f}" data-width="{badge_width:.1f}">')
    out.append(f'<rect x="{badge_x:.1f}" y="{y + 9:.1f}" width="{badge_width:.1f}" height="20" rx="10" fill="#fff" '
               f'stroke="{stroke}" stroke-width="1.2"/>')
    text(out, badge_x + badge_width / 2, y + 23.5, label, 11.5, "bold", stroke, "middle")
    out.append("</g>")
    if kinds:
        out.append(f'<line class="separator" x1="{x + 16}" y1="{y + height - MARKS_ROW:.1f}" x2="{x + width - 10}" '
                   f'y2="{y + height - MARKS_ROW:.1f}" stroke="{stroke}" stroke-opacity=".35"/>')
        slot = (width - 28) / len(kinds)
        for i, kind in enumerate(kinds):
            mark = box.get("marks", {}).get(kind["key"])
            out.append(f'<g class="slot" data-kind="{escape(kind["key"])}" data-mark="{mark or "none"}">')
            emoji_slot(out, x + 16 + slot * (i + 0.5), y + height - 19, kind["emoji"], mark, stroke, min(26, slot - 2))
            out.append("</g>")
    out.append("</g>")


def legend(out, y, heading, entries, canvas_width):
    """Two columns of (draw_icon(x, y), bold name, wrapped description); returns the y below it."""
    text(out, MARGIN, y, heading, 14, "bold")
    column_width = (canvas_width - 2 * MARGIN) / 2
    name_width = max(measure(name, 12.5, "bold") for _, name, _ in entries) + 16
    wrapped = [wrap(description, 12.5, "normal", column_width - 34 - name_width - 20) for _, _, description in entries]
    half = math.ceil(len(entries) / 2)
    y += 30
    for row in range(half):
        in_row = [i for i in (row, row + half) if i < len(entries)]
        for i in in_row:
            x = MARGIN + (i >= half) * column_width
            entries[i][0](x, y)
            text(out, x + 34, y + 4, entries[i][1], 12.5, "bold")
            for j, line in enumerate(wrapped[i]):
                text(out, x + 34 + name_width, y + 4 + 16 * j, line, 12.5, "normal", GREY)
        y += 10 + 16 * max(len(wrapped[i]) for i in in_row)
    return y


def render(spec):
    """Returns the SVG text and its width and height in px."""
    boxes = {box["id"]: box for box in spec["boxes"]}
    ids = {c: [box["id"] for box in spec["boxes"] if box["column"] == c] for c in COLUMNS}
    groups, kinds, links = spec.get("groups", {}), spec.get("kinds", []), [tuple(link) for link in spec.get("links", [])]
    unit = spec.get("unit", "case")
    shown = [c for c in COLUMNS if c != "removed" or ids["removed"]]
    group_colour = {g: fields.get("colour", PALETTE[i % len(PALETTE)]) for i, (g, fields) in enumerate(groups.items())}

    def colour(b):
        column = boxes[b]["column"]
        return {"after": AFTER_COLOUR, "removed": REMOVED_COLOUR}.get(column) or group_colour.get(boxes[b].get("group"), UNGROUPED_COLOUR)

    x = {"removed": MARGIN}
    x["before"] = MARGIN + (COLUMN_WIDTH["removed"] + GAP_LEFT_OF_BEFORE if ids["removed"] else 0)
    x["after"] = x["before"] + COLUMN_WIDTH["before"] + GAP_RIGHT_OF_BEFORE
    width = x["after"] + COLUMN_WIDTH["after"] + MARGIN

    blocks = [[b for b in ids["before"] if boxes[b]["group"] == g] for g in groups] if groups else [ids["before"]]
    blocks, after = arrange([block for block in blocks if block], ids["after"], ids["removed"], links,
                            spec.get("order", {}).get("after") == "auto")

    out = []
    titles = wrap(spec["title"], 22, "bold", width - 2 * MARGIN)
    for i, line in enumerate(titles):
        text(out, MARGIN, 42 + 28 * i, line, 22, "bold")
    y = 42 + 28 * (len(titles) - 1)
    if kinds:
        y = legend(out, y + 42, "Kinds", [
            (lambda lx, ly, e=kind["emoji"]: out.append(f'<text x="{lx}" y="{ly + 5:.1f}" font-size="18" font-family="{EMOJI_FONT}">{escape(e)}</text>'),
             kind["name"], kind.get("meaning", "")) for kind in kinds], width) - 26

    heading_y = y + 50
    settings = spec.get("columns", {})
    subtitles = {}
    for c in shown:
        total = settings.get(c, {}).get("total", sum(boxes[b]["count"] for b in ids[c]))
        subtitle = plural(unit, total) + (f", {settings[c]['subtitle']}" if settings.get(c, {}).get("subtitle") else "")
        subtitles[c] = (total, wrap(subtitle, 13, "normal", COLUMN_WIDTH[c]))
    rule_y = heading_y + 32 + 16 * (max(len(lines) for _, lines in subtitles.values()) - 1)
    for c in shown:
        text(out, x[c], heading_y, settings.get(c, {}).get("heading", DEFAULT_HEADINGS[c]), 20, "bold")
        total, lines = subtitles[c]
        for i, line in enumerate(lines):
            out.append(f'<g class="subtitle" data-column="{c}" data-total="{total}">')
            text(out, x[c], heading_y + 21 + 16 * i, line, 13, "normal", GREY)
            out.append("</g>")
        out.append(f'<line x1="{x[c]}" y1="{rule_y}" x2="{x[c] + COLUMN_WIDTH[c]}" y2="{rule_y}" stroke="{INK}" stroke-width="2"/>')

    layout = {b: box_text(boxes[b], COLUMN_WIDTH[boxes[b]["column"]], unit, boxes[b]["column"] == "after") for b in boxes}
    height = {c: max((layout[b][4] for b in ids[c]), default=0) + (MARKS_ROW if kinds else 10) for c in COLUMNS}
    top_y = rule_y + 45
    top = {}
    y = top_y
    for i, block in enumerate(blocks):
        y += GROUP_GAP if i else 0
        for b in block:
            top[b] = y
            y += height["before"] + BOX_GAP
    before_span = y - BOX_GAP - top_y
    h = height["after"]
    gap = max(BOX_GAP, (before_span - len(after) * h) / (len(after) - 1)) if len(after) > 1 else 0
    y = top_y + max(0, (before_span - len(after) * h - (len(after) - 1) * gap) / 2)
    for b in after:
        top[b] = y
        y += h + gap

    def centre(b):
        return top[b] + height[boxes[b]["column"]] / 2

    h = height["removed"]
    previous_bottom = -math.inf
    for r in sorted(ids["removed"], key=lambda r: mean([centre(a) for a, t in links if t == r])):
        wanted = mean([centre(a) for a, t in links if t == r])
        middle = max(wanted if wanted < math.inf else 0, top_y + h / 2, previous_bottom + REMOVED_GAP + h / 2)
        top[r] = middle - h / 2
        previous_bottom = middle + h / 2

    def arrow_end(box_id, others, other):
        """y of one of several arrow ends spread over box_id's side, kept inside the box."""
        k = len(others)
        step = min(ARROW_SPREAD, (height[boxes[box_id]["column"]] - 2 * ARROW_INSET) / (k - 1)) if k > 1 else 0
        return centre(box_id) + (others.index(other) - (k - 1) / 2) * step

    arrows, markers = [], {}
    for a, b in links:
        side = boxes[b]["column"]
        y0 = arrow_end(a, sorted((t for s, t in links if s == a and boxes[t]["column"] == side), key=centre), b)
        y1 = arrow_end(b, sorted((s for s, t in links if t == b), key=centre), a)
        if side == "after":
            x0, x1, stroke, style = x["before"] + COLUMN_WIDTH["before"], x["after"] - 1, colour(a), 'stroke-width="1.7" opacity=".75"'
        else:
            x0, x1, stroke, style = x["before"], x["removed"] + COLUMN_WIDTH["removed"] + 1, REMOVED_COLOUR, \
                'stroke-width="2" opacity=".9" stroke-dasharray="6 4"'
        markers[stroke] = f"arrow-{stroke[1:]}"
        bend = (x1 - x0) / 2
        arrows.append(f'<path class="arrow" data-from="{escape(a)}" data-to="{escape(b)}" d="M{x0},{y0:.1f} C{x0 + bend:.1f},{y0:.1f} {x1 - bend:.1f},{y1:.1f} {x1},{y1:.1f}" '
                      f'fill="none" stroke="{stroke}" {style} marker-end="url(#{markers[stroke]})"/>')
    out += arrows
    for b in boxes:
        draw_box(out, boxes[b], x[boxes[b]["column"]], top[b], COLUMN_WIDTH[boxes[b]["column"]], height[boxes[b]["column"]],
                 colour(b), layout[b], kinds)

    y = max(top[b] + height[boxes[b]["column"]] for b in boxes) + 50
    if kinds:
        text(out, MARGIN, y, "Marks on each box", 14, "bold")
        for i, (mark, label) in enumerate([("yes", "yes: the box covers this kind"),
                                           ("part", "part: the box covers part of it; the notes say how"),
                                           (None, "faint: the box does not cover it")]):
            emoji_slot(out, MARGIN + 14, y + 28 + 26 * i, kinds[0]["emoji"], mark, GREY)
            text(out, MARGIN + 40, y + 32 + 26 * i, label, 12.5, "normal", "#333")
        y += 120
    if groups:
        y = legend(out, y, "Groups", [
            (lambda lx, ly, c=group_colour[g]: out.append(f'<rect x="{lx}" y="{ly - 11:.1f}" width="16" height="16" rx="3" '
                                                          f'fill="{tint(c)}" stroke="{c}" stroke-width="1.6"/>'),
             fields.get("label", g), fields.get("description", "")) for g, fields in groups.items()], width) + 24
    if spec.get("notes"):
        text(out, MARGIN, y, "Reading the diagram", 14, "bold")
        lines = [line for note in spec["notes"] for line in wrap(note, 12.5, "normal", width - 2 * MARGIN)]
        for i, line in enumerate(lines):
            text(out, MARGIN, y + 22 + 19 * i, line, 12.5, "normal", "#333")
        y += 22 + 19 * len(lines)
    canvas_height = math.ceil(y + 20)

    head = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{canvas_height}" '
            f'viewBox="0 0 {width} {canvas_height}" font-family="{FONT}">',
            f"<title>{escape(spec['title'])}</title>", "<defs>"]
    head += [f'<marker id="{m}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">'
             f'<path d="M0,0 L10,5 L0,10 z" fill="{stroke}"/></marker>' for stroke, m in markers.items()]
    head += ["</defs>", f'<rect width="{width}" height="{canvas_height}" fill="#ffffff"/>']
    return "\n".join(head + out + ["</svg>"]) + "\n", width, canvas_height


def render_png(svg_path, png_path, width, height):
    chromium = os.environ.get("CHROMIUM", "chromium")
    if not shutil.which(chromium):
        sys.exit(f"--png needs Chromium, and {chromium!r} is not on PATH (set $CHROMIUM); the SVG was written")
    # software drawing, as in ../shared/chromium.sh, which says why; repeated since this folder works on its own
    subprocess.run([chromium, "--headless", "--disable-gpu", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-rasterization",
                    "--disable-accelerated-video-decode", "--hide-scrollbars", "--force-device-scale-factor=2",
                    f"--window-size={width},{height}", f"--screenshot={Path(png_path).resolve()}",
                    Path(svg_path).resolve().as_uri()], check=True, capture_output=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("spec")
    parser.add_argument("svg")
    parser.add_argument("--png", help="also render a PNG at 2x with headless Chromium ($CHROMIUM, default chromium)")
    args = parser.parse_args()
    try:
        spec = json.loads(Path(args.spec).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        sys.exit(f"{args.spec}: {error}")
    errors, warnings = validate(spec)
    for warning in warnings:
        print(f"{args.spec}: warning: {warning}", file=sys.stderr)
    if errors:
        sys.exit("\n".join(f"{args.spec}: error: {error}" for error in errors))
    svg, width, height = render(spec)
    Path(args.svg).write_text(svg, encoding="utf-8")
    if args.png:
        render_png(args.svg, args.png, width, height)


if __name__ == "__main__":
    main()
