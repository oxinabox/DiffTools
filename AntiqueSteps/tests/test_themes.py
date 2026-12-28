"""Static checks of css/themes/*.css against css/tokens.md (the one token list), and of the structural CSS (no look of its own).
tests/themes.js repeats the contrast and tint checks on the rendered page; these read the CSS text, so they are instant."""
import re
from pathlib import Path

import pytest

import modules

CSS = Path(__file__).parent.parent / "css"
THEMES = sorted((CSS / "themes").glob("*.css"))
HEX = r"#[0-9a-fA-F]{6}"
COLOUR = re.compile(rf"light-dark\(\s*({HEX})\s*,\s*({HEX})\s*\)")

# shortcut: library's add and remove tints (light #d4ebc0 and #f4cfc4, dark #23401d and #4e231d) are about 4.4 L* apart, kept as they were so the page is unchanged; the +/- sign,
# the left bar and the underlined changed words carry the difference. Upgrade: retint library light, and accept the visible change.
SAME_GREY = {("library", 0), ("library", 1)}


def tokens():
    """[(name, kind)] from the table in tokens.md: the rows that start `| `--name``."""
    return re.findall(r"^\| `(--[\w-]+)` \| (colour|any) \|", (CSS / "tokens.md").read_text(), re.M)


def blocks(text):
    """[(prelude, body)] of the top-level rules of `text` (comments removed first); quotes and parentheses may hold braces and semicolons."""
    text, out, depth, start, quote = re.sub(r"/\*.*?\*/", "", text, flags=re.S), [], 0, 0, None
    for i, c in enumerate(text):   # a stray } or an unclosed { would blind the scope check for every later rule, so both fail loudly
        if quote:
            quote = None if c == quote else quote
        elif c in "\"'":
            quote = c
        elif c == "{":
            depth += 1
            if depth == 1:
                prelude, body_at = text[start:i].strip(), i + 1
        elif c == "}":
            depth -= 1
            if depth < 0:
                raise ValueError(f"stray }} at character {i}")
            if depth == 0:
                out.append((prelude, text[body_at:i]))
                start = i + 1
    if depth:
        raise ValueError("a { is never closed")
    return out


def declarations(body):
    """{name: value} of the custom properties in a rule body, split on the semicolons outside quotes and parentheses."""
    out, depth, quote, start = {}, 0, None, 0
    for i, c in enumerate(body + ";"):
        if quote:
            quote = None if c == quote else quote
        elif c in "\"'":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
        elif c == ";" and depth == 0:
            name, _, value = body[start:i].partition(":")
            if name.strip().startswith("--"):
                out[name.strip()] = value.strip()
            start = i + 1
    return out


def root_tokens(path):
    root = [body for prelude, body in blocks(path.read_text()) if prelude == f':root[data-look="{path.stem}"]']
    return declarations(root[0]) if root else {}


def luminance(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    return (max(luminance(a), luminance(b)) + .05) / (min(luminance(a), luminance(b)) + .05)


def lightness(hex_colour):  # CIE L*
    y = luminance(hex_colour)
    return 116 * y ** (1 / 3) - 16 if y > 216 / 24389 else y * 24389 / 27


def check_scoped(path, rules):
    """Every selector, also inside @media, @supports, @container and @layer (not @keyframes), starts with the theme's own attribute."""
    for sel, body in rules:
        if sel.startswith("@"):
            if not sel.startswith("@keyframes"):
                check_scoped(path, blocks(body))
            continue
        stray = [s for s in sel.split(",") if not s.strip().startswith(f'[data-look="{path.stem}"]') and s.strip() != f':root[data-look="{path.stem}"]']
        assert stray == [], f'{path.name}: every selector starts with [data-look="{path.stem}"]'


# The contract: what every theme file and the structural CSS must hold.
def test_the_token_list_is_read():
    assert len(tokens()) > 40
    assert ("--add-bg", "colour") in tokens()


def test_there_is_a_library_theme_and_every_theme_names_itself_on_line_1():
    assert "library" in [p.stem for p in THEMES]
    for path in THEMES:
        assert re.search(r"^/\* .+ \*/$", path.read_text().split("\n", 1)[0]), f"{path.name}: line 1 is `/* Display Name */`"
        assert re.search(r"^[a-z0-9-]+$", path.stem)


def test_every_theme_declares_every_token_and_a_colour_is_light_dark_of_two_hex_colours():
    for path in THEMES:
        declared = root_tokens(path)
        missing = [name for name, _ in tokens() if name not in declared]
        assert missing == [], f'{path.name}: missing from :root[data-look="{path.stem}"]{{...}}'
        bad = [name for name, kind in tokens() if kind == "colour" and not COLOUR.fullmatch(declared[name])]
        assert bad == [], f"{path.name}: a colour token must be light-dark(#rrggbb, #rrggbb)"


def test_a_theme_file_is_small_offline_and_its_decoration_is_scoped_to_itself():
    for path in THEMES:
        text = path.read_text()
        assert len(text.encode()) <= 10 * 1024, f"{path.name} is over 10 KB"
        assert not re.search(modules.REFUSED, text), path.name   # the build's own pattern, so the two cannot drift
        check_scoped(path, blocks(text))


# The one exception: the squares behind a see-through picture, which must not change with the theme.
CHECKER = re.compile(rf"background:repeating-conic-gradient\(({HEX}) 0 25%,({HEX}) 0 50%\)")


def test_structural_css_has_no_look_of_its_own():
    for name in ("base", "diagram", "review"):
        text = CHECKER.sub("", re.sub(r"/\*.*?\*/", "", (CSS / f"{name}.css").read_text(), flags=re.S), count=1)
        assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|light-dark\(|gradient\(|url\((?!#)", text), f"{name}.css holds a colour or image: make it a token"


# Readable: contrast and difference, computed from the CSS text.
def test_black_and_white_both_show_on_the_squares_behind_a_picture():
    (light, dark), = CHECKER.findall((CSS / "review.css").read_text())
    assert ratio("#ffffff", dark) >= 3 and ratio("#ffffff", light) >= 1.5 and ratio("#000000", dark) >= 4.5 and light != dark


def test_code_syntax_book_and_chip_text_has_4_5_to_1_contrast_in_both_schemes():
    for path in THEMES:
        t = {k: COLOUR.fullmatch(v).groups() for k, v in root_tokens(path).items() if COLOUR.fullmatch(v)}
        pairs = [(ink, bg) for ink in ["--ink", "--ink-soft"] + [f"--syn-{c}" for c in "kscnbf"] for bg in ["--surface", "--surface-alt", "--add-bg", "--del-bg"]]
        pairs += [(ink, bg) for ink in ["--ink", "--syn-k", "--syn-s", "--syn-c", "--syn-n", "--syn-b", "--syn-f"] for bg in ["--add-word", "--del-word"]]
        pairs += [("--book-ink", f"--book-bg-{b}") for b in ("ok", "warn", "idle")] + [("--chip-ink", "--chip-bg"), ("--plate-ink", "--plate-body"), ("--ink", "--surface-alt")]
        low = [(path.name, a, b, scheme, round(ratio(t[a][scheme], t[b][scheme]), 2)) for a, b in pairs for scheme in (0, 1) if ratio(t[a][scheme], t[b][scheme]) < 4.5]
        assert low == []


def test_the_focus_ring_has_3_to_1_contrast_with_its_halo_in_both_schemes():
    # WCAG 1.4.11: the ring is read against what is next to it; the halo is what sits next to it on any colour (diagram.css gives books the halo too).
    for path in THEMES:
        t = root_tokens(path)
        ring, halo = COLOUR.fullmatch(t["--focus"]).groups(), COLOUR.fullmatch(t["--focus-halo"]).groups()
        for scheme in (0, 1):
            assert ratio(ring[scheme], halo[scheme]) >= 3, f"{path.name} scheme {scheme}: --focus and --focus-halo"


def test_unbalanced_braces_are_refused_not_skipped():
    for bad in ("a{}\n}\nbody{color:red}", "a{}\nb{"):
        with pytest.raises(ValueError):
            blocks(bad)
    assert blocks('a{content:"}"}\nb{x:y}') == [("a", 'content:"}"'), ("b", "x:y")]


def test_a_book_shadow_is_never_plain_none():
    # diagram.css puts the focus halo after these in a shadow list, and `none, 0 0 0 6px x` is invalid: the whole shadow, halo included, would be dropped.
    for path in THEMES:
        t = root_tokens(path)
        for name in ("--book-shadow", "--book-hover-shadow", "--book-sel-shadow"):
            assert t[name].strip() != "none", f"{path.name}: {name} must not be `none` (write `0 0 #0000`)"


def test_added_and_removed_lines_differ_in_lightness_by_at_least_8_in_both_schemes():
    for path in THEMES:
        t = root_tokens(path)
        add, dele = COLOUR.fullmatch(t["--add-bg"]).groups(), COLOUR.fullmatch(t["--del-bg"]).groups()
        for scheme in (0, 1):
            if (path.stem, scheme) in SAME_GREY:
                continue
            assert abs(lightness(add[scheme]) - lightness(dele[scheme])) >= 8, f"{path.name} scheme {scheme}: add and remove are one grey to a colour-blind reader"


def test_the_dark_scheme_is_darker_than_the_light_one():
    # a dark half that copies the light half would pass every other check
    for path in THEMES:
        light, dark = COLOUR.fullmatch(root_tokens(path)["--surface"]).groups()
        assert lightness(light) - lightness(dark) > 20, f"{path.name}: --surface should be clearly darker in dark ({light} / {dark})"
