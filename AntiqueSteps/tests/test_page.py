import tempfile
import unittest
from pathlib import Path

import build

DATA = {"title": "T"}


class Assemble(unittest.TestCase):
    def test_page_holds_the_css_modules_in_order_and_no_placeholder(self):
        page = build.assemble(DATA)
        for placeholder in ("/*CSS*/", "/*DIFF*/", "<!--DATA-->", "<!--TITLE-->"):
            self.assertNotIn(placeholder, page)
        first = [page.index(marker) for marker in (":root{color-scheme", "#diagram{display", "#catalogue{list-style")]
        self.assertEqual(first, sorted(first))

    def test_css_module_that_would_close_the_style_element_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp) / "bad.css"
            bad.write_text("a{color:red}\n</STYLE><script>alert(1)</script>\n")
            with self.assertRaises(SystemExit) as refused:
                build.assemble(DATA, css=[bad])
        self.assertIn("bad.css", str(refused.exception))


if __name__ == "__main__":
    unittest.main()
