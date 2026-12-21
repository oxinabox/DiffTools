"""How wide each file box wants to be: pure functions of a diff's text, so the page needs no measuring."""

import re

MIN, MAX = 60, 122  # characters: a box is never narrower than 60, and 122 is 120 plus a little air
# The row's line numbers, sign and + button, in ch of the box's monospace font (check.sh measures them in Chromium).
GUTTER = 21


def box_width(lengths):
    """The box's preferred width in ch: the 90th-percentile line length (nearest rank), clamped to MIN..MAX, plus the gutters.
    The few lines longer than that scroll inside the box."""
    p90 = sorted(lengths)[-(-9 * len(lengths) // 10) - 1] if lengths else 0
    return min(max(p90, MIN), MAX) + GUTTER


def widths(diff):
    """{path: box_width} for each file of a unified diff. Its lines are the ones after the first @@, minus their sign."""
    # shortcut: a tab counts as one character and hidden context lines are not counted, so a tabbed file may scroll; upgrade by expanding tabs
    found = {}
    for section in re.split(r"(?m)^(?=diff --git )", diff):
        if section.startswith("diff --git "):
            path = section.split("\n", 1)[0].split(" b/", 1)[1]
            body = section.partition("\n@@")[2].split("\n")[1:]  # after the hunk header; later headers are '@@' lines, not content
            found[path] = box_width([len(line) - 1 for line in body if line[:1] in ("+", "-", " ")])
    return found
