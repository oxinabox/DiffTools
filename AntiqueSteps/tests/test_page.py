import json
import re
from pathlib import Path

import pytest

import build
import modules
from tests.page_data import texts

DATA = {"title": "T"}
HERE = Path(__file__).parent.parent


def test_every_text_comes_back_unchanged_from_the_line_table():
    blobs = {"a": "one\ntwo\nthree\n", "no end": "one\ntwo", "empty": "", "newline": "\n", "blank": "\n\n\none\n\n", "twice": "two\ntwo\none\n",
             "crlf": "one\r\ntwo\r\n", "other breaks": "a\rb\u2028c\u2029d\x0be\x0cf\x85g\n"}
    assert texts(*build.line_table(blobs)) == blobs


def test_a_line_is_stored_once_and_neighbours_as_one_run():
    # js/files.js reads this form: the same example is in tests/files.test.js
    assert build.line_table({"a": "one\ntwo\nthree\n", "b": "one\nnew\nthree\n"}) == (
        ["one", "two", "three", "", "new"], {"a": [0, 4], "b": [0, 1, 4, 1, 2, 2]})


def test_page_holds_the_css_modules_in_order_and_no_placeholder():
    page = build.assemble(DATA)
    for placeholder in ("/*CSS*/", "/*JS*/", "/*DIFF*/", "<!--DATA-->", "<!--TITLE-->"):
        assert placeholder not in page
    first = [page.index(marker) for marker in (":root{color-scheme", "#diagram{position", "section.node{margin")]
    assert first == sorted(first)


def test_css_module_that_would_close_the_style_element_is_refused(tmp_path):
    bad = tmp_path / "bad.css"
    bad.write_text("a{color:red}\n</STYLE><script>alert(1)</script>\n")
    with pytest.raises(SystemExit) as refused:
        build.assemble(DATA, css=[bad])
    assert "bad.css" in str(refused.value)


def test_theme_files_come_after_the_structural_css_and_the_page_opens_in_the_stack_s_theme():
    page = build.assemble(DATA)
    assert '<html lang="en" data-look="library">' in page
    assert '<html lang="en" data-look="paperink">' in build.assemble({**DATA, "theme": "paperink"})
    assert page.index("section.node{margin") < page.index(':root[data-look="library"]')
    assert "library" in [t["id"] for t in json.loads(re.search(r'id="data">(.*?)</script>', page, re.S).group(1))["themes"]]


def test_theme_file_that_ends_the_style_element_or_reaches_the_network_is_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(modules, "THEMES", tmp_path)
    (tmp_path / "library.css").write_text("/* Library */\n")
    for bad in ("a{}</style>", "a{background:url(http://x/y.png)}", "a{background:url(https://x/y.png)}", "@import 'x.css';", "a{background:url(//evil.example/x.png)}", 'a{background:image-set("//evil/x.png" 1x)}', 'a{background:-webkit-image-set("x.png" 1x)}', "a{content:src(x)}", r"a{background:u\72l(//evil/x)}", "a{background:url( 'x.png')}", 'a{background:url("//x")}'):
        (tmp_path / "evil.css").write_text("/* Evil */\n" + bad)
        with pytest.raises(SystemExit) as refused:
            build.assemble(DATA)
        assert "evil.css" in str(refused.value), bad


def test_theme_file_without_a_display_name_on_line_1_is_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(modules, "THEMES", tmp_path)
    (tmp_path / "library.css").write_text("/* Library */\n")
    (tmp_path / "plain.css").write_text("a{}\n")
    with pytest.raises(SystemExit) as refused:
        build.assemble(DATA)
    assert "plain.css" in str(refused.value)


def test_js_module_that_would_close_the_script_element_or_open_a_comment_is_refused(tmp_path):
    module = tmp_path / "bad.js"
    for bad in ("const a = '</script><b>';\n", "const a = '<!--';\n"):
        module.write_text(bad)
        with pytest.raises(SystemExit) as refused:
            build.assemble(DATA, js=[module])
        assert "bad.js" in str(refused.value)


def test_page_holds_every_js_module():
    page = build.assemble(DATA)
    for path in build.JS:
        assert path.read_text() in page


def test_toggle_is_three_fixed_buttons_and_its_script_builds_no_html():
    # The labels are constants in page.html, so no text reaches the page as markup; the script only sets attributes. The behaviour is tests/scheme.js.
    group = re.search(r'<div id="scheme"[^>]*>(.*?)</div>', (HERE / "page.html").read_text(), re.S)
    assert (re.findall(r'<button type="button" data-scheme="(\w+)" id="scheme-\1">(\w+)</button>', group.group(1))
            == [("system", "System"), ("light", "Light"), ("dark", "Dark")])
    ui = (HERE / "js" / "ui.js").read_text()
    script = ui[ui.index("// The colour-scheme toggle"):ui.index("// The saved selection")]
    assert "data-theme" in script
    assert not re.search(r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|'data-look'|dataset\.look", script)


def test_page_loads_nothing_from_the_network():
    # no remote link, script, image, @import or url() outside the diff data
    page = build.assemble(json.loads((HERE / "example" / "skip-stack.json").read_text()))  # all pending: no repo needed
    page = re.sub(r'<script type="application/json" id="data">.*?</script>', "", page, flags=re.S)
    remote = re.findall(r'<(?:link|script|img)\b[^>]*(?:href|src)=["\']?https?:[^>]*>|@import[^;]*|url\(\s*["\']?https?:[^)]*\)', page, re.I)
    assert remote == []
