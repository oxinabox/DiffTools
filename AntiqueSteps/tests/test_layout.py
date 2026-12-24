import layout
from layout import GUTTER, MAX, MIN


def file_diff(path, lines, header="@@ -1 +1 @@"):
    return f"diff --git a/{path} b/{path}\nindex 1..2 100644\n--- a/{path}\n+++ b/{path}\n{header}\n" + "".join(l + "\n" for l in lines)


# box_width: the 90th-percentile line length, clamped to MIN..MAX, plus the gutters, in ch
def test_short_lines_are_raised_to_the_minimum():
    assert layout.box_width([3, 5, 8]) == MIN + GUTTER


def test_long_lines_are_cut_to_the_maximum():
    assert layout.box_width([400] * 10) == MAX + GUTTER


def test_one_line():
    assert layout.box_width([90]) == 90 + GUTTER


def test_empty_file_has_the_minimum():
    assert layout.box_width([]) == MIN + GUTTER


def test_a_few_long_lines_do_not_widen_the_box():
    # 100 lines of 70, then 10 of 200: nearest-rank p90 is the 99th of 110 lines, still 70 -- the long ones scroll
    assert layout.box_width([70] * 100 + [200] * 10) == 70 + GUTTER
    # one 200 among 10 lines is above the 90th percentile too
    assert layout.box_width([70] * 9 + [200]) == 70 + GUTTER


def test_clamp_bounds_are_the_documented_ones():
    assert (MIN, MAX) == (40, 122)


def test_widths_are_per_file_from_the_diffs_content_lines():
    text = file_diff("a.py", ["+" + "x" * 90, " " + "y" * 90, "-" + "z" * 90]) + file_diff("b.py", ["+hi"])
    assert layout.widths(text) == {"a.py": 90 + GUTTER, "b.py": MIN + GUTTER}


def test_header_lines_and_no_newline_markers_are_not_content():
    # "--- a/x" and "+++ b/x" are above the first hunk; "\ No newline at end of file" is not a line of the file
    text = file_diff("a.py", ["+" + "x" * 100, "\\ No newline at end of file"])
    assert layout.widths(text) == {"a.py": 100 + GUTTER}


def test_a_dash_dash_line_inside_a_hunk_is_a_content_line():
    assert layout.widths(file_diff("a.py", ["--" + "x" * 99])) == {"a.py": 100 + GUTTER}


def test_a_file_with_no_hunks_is_the_minimum():
    # a rename, a mode change, a binary file
    assert layout.widths("diff --git a/a b/b\nsimilarity index 100%\nrename from a\nrename to b\n") == {"b": MIN + GUTTER}


def test_no_diff_no_files():
    assert layout.widths("") == {}
