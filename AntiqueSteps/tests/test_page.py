import json
import re
import tempfile
import unittest
from pathlib import Path

import build

DATA = {"title": "T"}
HERE = Path(__file__).parent.parent


class Assemble(unittest.TestCase):
    def test_page_holds_the_css_modules_in_order_and_no_placeholder(self):
        page = build.assemble(DATA)
        for placeholder in ("/*CSS*/", "/*JS*/", "/*DIFF*/", "<!--DATA-->", "<!--TITLE-->"):
            self.assertNotIn(placeholder, page)
        first = [page.index(marker) for marker in (":root{color-scheme", "#diagram{position", "section.node{margin")]
        self.assertEqual(first, sorted(first))

    def test_css_module_that_would_close_the_style_element_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "bad.css"
            bad.write_text("a{color:red}\n</STYLE><script>alert(1)</script>\n")
            with self.assertRaises(SystemExit) as refused:
                build.assemble(DATA, css=[bad])
        self.assertIn("bad.css", str(refused.exception))

    def test_js_module_that_would_close_the_script_element_or_open_a_comment_is_refused(self):
        for bad in ("const a = '</script><b>';\n", "const a = '<!--';\n"):
            with tempfile.TemporaryDirectory() as tmp:
                module = Path(tmp) / "bad.js"
                module.write_text(bad)
                with self.assertRaises(SystemExit) as refused:
                    build.assemble(DATA, js=[module])
            self.assertIn("bad.js", str(refused.exception))

    def test_page_holds_every_js_module(self):
        page = build.assemble(DATA)
        for path in build.JS:
            self.assertIn(path.read_text(), page)


class Accessible(unittest.TestCase):
    page = build.assemble(json.loads((HERE / "example" / "skip-stack.json").read_text()))  # all pending: no repo needed

    def test_code_text_and_syntax_colours_have_4_5_to_1_contrast_on_every_row_tint_in_light_and_dark(self):
        # Code text (--ink) and each syntax colour on every row tint, light and dark (WCAG), read from the CSS tokens.
        token = lambda name: re.search(rf"--{name}:light-dark\((#\w{{6}}),(#\w{{6}})\)", self.page).groups()

        def luminance(hex_colour):
            c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        ratio = lambda a, b: (max(luminance(a), luminance(b)) + .05) / (min(luminance(a), luminance(b)) + .05)
        inks = ["ink"] + [f"syn-{c}" for c in "kscnbf"]
        low = [(i, t, theme, round(ratio(token(i)[theme], token(t)[theme]), 2)) for i in inks for t in ["paper", "paper2", "add", "del", "add-strong", "del-strong"]
               for theme in (0, 1) if ratio(token(i)[theme], token(t)[theme]) < 4.5]
        self.assertEqual(low, [])

    def test_book_text_has_4_5_to_1_contrast_on_each_book_colour(self):
        # Books: gilt text on the ok, warn and idle leathers (the same in both themes); a pending book is ink on --paper (covered above).
        hexes = {name: re.search(rf"--{name}:(#\w{{6}})", self.page).group(1) for name in ("gilt", "ok", "warn", "idle")}

        def luminance(hex_colour):
            c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        low = {t: round((luminance(hexes["gilt"]) + .05) / (luminance(hexes[t]) + .05), 2) for t in ("ok", "warn", "idle")}
        self.assertEqual({t: r for t, r in low.items() if r < 4.5}, {})

    def test_page_loads_nothing_from_the_network(self):
        # no remote link, script, image, @import or url() outside the diff data
        page = re.sub(r'<script type="application/json" id="data">.*?</script>', "", self.page, flags=re.S)
        remote = re.findall(r'<(?:link|script|img)\b[^>]*(?:href|src)=["\']?https?:[^>]*>|@import[^;]*|url\(\s*["\']?https?:[^)]*\)', page, re.I)
        self.assertEqual(remote, [])


if __name__ == "__main__":
    unittest.main()
