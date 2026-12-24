import json
import re
import tempfile
import unittest
import unittest.mock
from pathlib import Path

import build
import modules
from tests.page_data import texts

DATA = {"title": "T"}
HERE = Path(__file__).parent.parent


class LineTable(unittest.TestCase):
    def test_every_text_comes_back_unchanged(self):
        blobs = {"a": "one\ntwo\nthree\n", "no end": "one\ntwo", "empty": "", "newline": "\n", "blank": "\n\n\none\n\n", "twice": "two\ntwo\none\n",
                 "crlf": "one\r\ntwo\r\n", "other breaks": "a\rb\u2028c\u2029d\x0be\x0cf\x85g\n"}
        self.assertEqual(texts(*build.line_table(blobs)), blobs)

    def test_a_line_is_stored_once_and_neighbours_as_one_run(self):
        # js/files.js reads this form: the same example is in tests/files.test.js
        self.assertEqual(build.line_table({"a": "one\ntwo\nthree\n", "b": "one\nnew\nthree\n"}),
                         (["one", "two", "three", "", "new"], {"a": [0, 4], "b": [0, 1, 4, 1, 2, 2]}))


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

    def test_theme_files_come_after_the_structural_css_and_the_page_opens_in_the_stack_s_theme(self):
        page = build.assemble(DATA)
        self.assertIn('<html lang="en" data-look="library">', page)
        self.assertIn('<html lang="en" data-look="paperink">', build.assemble({**DATA, "theme": "paperink"}))
        self.assertLess(page.index("section.node{margin"), page.index(':root[data-look="library"]'))
        self.assertIn("library", [t["id"] for t in json.loads(re.search(r'id="data">(.*?)</script>', page, re.S).group(1))["themes"]])

    def test_theme_file_that_ends_the_style_element_or_reaches_the_network_is_refused(self):
        for bad in ("a{}</style>", "a{background:url(http://x/y.png)}", "a{background:url(https://x/y.png)}", "@import 'x.css';", "a{background:url(//evil.example/x.png)}", 'a{background:image-set("//evil/x.png" 1x)}', 'a{background:-webkit-image-set("x.png" 1x)}', "a{content:src(x)}", r"a{background:u\72l(//evil/x)}", "a{background:url( 'x.png')}", 'a{background:url("//x")}'):
            with tempfile.TemporaryDirectory() as tmp, unittest.mock.patch.object(modules, "THEMES", Path(tmp)):
                (Path(tmp) / "library.css").write_text("/* Library */\n")
                (Path(tmp) / "evil.css").write_text("/* Evil */\n" + bad)
                with self.assertRaises(SystemExit) as refused:
                    build.assemble(DATA)
            self.assertIn("evil.css", str(refused.exception), bad)

    def test_theme_file_without_a_display_name_on_line_1_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp, unittest.mock.patch.object(modules, "THEMES", Path(tmp)):
            (Path(tmp) / "library.css").write_text("/* Library */\n")
            (Path(tmp) / "plain.css").write_text("a{}\n")
            with self.assertRaises(SystemExit) as refused:
                build.assemble(DATA)
        self.assertIn("plain.css", str(refused.exception))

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


class SchemeToggle(unittest.TestCase):
    def test_toggle_is_three_fixed_buttons_and_its_script_builds_no_html(self):
        # The labels are constants in page.html, so no text reaches the page as markup; the script only sets attributes. The behaviour is tests/scheme.js.
        group = re.search(r'<div id="scheme"[^>]*>(.*?)</div>', (HERE / "page.html").read_text(), re.S)
        self.assertEqual(re.findall(r'<button type="button" data-scheme="(\w+)" id="scheme-\1">(\w+)</button>', group.group(1)),
                         [("system", "System"), ("light", "Light"), ("dark", "Dark")])
        ui = (HERE / "js" / "ui.js").read_text()
        script = ui[ui.index("// The colour-scheme toggle"):ui.index("// The saved selection")]
        self.assertIn("data-theme", script)
        self.assertNotRegex(script, r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|'data-look'|dataset\.look")


class Offline(unittest.TestCase):
    page = build.assemble(json.loads((HERE / "example" / "skip-stack.json").read_text()))  # all pending: no repo needed

    def test_page_loads_nothing_from_the_network(self):
        # no remote link, script, image, @import or url() outside the diff data
        page = re.sub(r'<script type="application/json" id="data">.*?</script>', "", self.page, flags=re.S)
        remote = re.findall(r'<(?:link|script|img)\b[^>]*(?:href|src)=["\']?https?:[^>]*>|@import[^;]*|url\(\s*["\']?https?:[^)]*\)', page, re.I)
        self.assertEqual(remote, [])


if __name__ == "__main__":
    unittest.main()
