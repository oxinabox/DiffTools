import contextlib
import io
import json
import re
import subprocess
import tempfile
import unittest
import unittest.mock
from html.parser import HTMLParser
from pathlib import Path

import build
import describe
from tests.page_data import data_of

PNG = b"\x89PNG\r\n\x1a\n kryptonite"
WEB = "https://example.com/foo/blob/topic/"
# Every tag and attribute a description may hold. No style but a table cell's text-align, no class but a fence's language.
ALLOWED = {"a": {"href", "title"}, "img": {"src", "alt", "loading"}, "details": {"id"}, "summary": set(), "div": {"class"}, "table": set(), "thead": set(), "tbody": set(),
           "tr": set(), "th": {"style"}, "td": {"style"}, "p": set(), "br": set(), "h4": set(), "ul": set(), "ol": {"start"}, "li": set(), "pre": set(),
           "code": {"class"}, "em": set(), "strong": set(), "blockquote": set(), "hr": set()}

HOSTILE = r"""
<script>window.__pwn=1</script>

<img src=x onerror=window.__pwn=1> <svg onload=window.__pwn=1> <details open ontoggle=window.__pwn=1> <DETAILS ontoggle=window.__pwn=1>

<details><summary onclick=window.__pwn=1>x</summary><iframe src=//evil.example></iframe></details>

</div></section></script><style>*{display:none}</style>

[a](javascript:window.__pwn=1) [b](JaVaScRiPt:window.__pwn=1) [c](java&#115;cript:window.__pwn=1) [d](data:text/html,x) [e](vbscript:x) [f](//evil.example/x)
[g](https://example.com/"onmouseover="window.__pwn=1) [h](https://example.com "t\" onclick=\"window.__pwn=1") [i](data:image/png;base64,AAAA) [j](blob:x) [k](#verdict)
<javascript:window.__pwn=1> <https://example.com/ok>

![x" onerror="window.__pwn=1](https://example.com/p.png) ![y](javascript:window.__pwn=1) ![z](data:image/png;base64,AAAA) ![w](../../../../etc/passwd) ![v](//evil.example/t.png)
![<img src=x onerror=window.__pwn=1>](https://example.com/p.png) ![x" onerror="window.__pwn=1](docs/p.png)

| <script>x</script> | <details> |
|:-:|--|
| <img src=x onerror=window.__pwn=1> | `</td><script>x</script>` |

```"><script>window.__pwn=1</script>
</code></pre><script>window.__pwn=1</script>
```

[<details>x<details><details><details><details><details><details><details><details><details><details><details><details>](https://example.com/leak) **<details>x<details><details><details><details><details><details><details><details><details><details><details><details>**

<details><details><summary>never closed
"""


class Tags(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.found = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.found.append((tag, dict(attrs)))


def tags(html, name=None):
    return [(t, a) if name is None else a for t, a in Tags(html).found if name in (None, t)]


class Markup(unittest.TestCase):
    def test_hostile_text_brings_in_no_tag_attribute_or_address_but_the_known_ones(self):
        out = describe.markup(HOSTILE, "PR1", lambda src: "img/p.png" if src == "docs/p.png" else None)
        for tag, attrs in tags(out):
            self.assertIn(tag, ALLOWED)
            self.assertLessEqual(set(attrs), ALLOWED[tag], f"{tag} {attrs}")
            if "href" in attrs:
                self.assertRegex(attrs["href"], r"^https?://")
            if "src" in attrs:
                self.assertEqual(attrs["src"], "img/p.png")
            if "style" in attrs:
                self.assertRegex(attrs["style"], r"^text-align:\w+$")
            if "id" in attrs:
                self.assertRegex(attrs["id"], r"^desc-PR1-\d+$")
            if "class" in attrs and tag == "div":
                self.assertEqual(attrs["class"], "tbl")
        self.assertIn("&lt;script&gt;window.__pwn=1&lt;/script&gt;", out, "raw HTML is shown as text, not dropped")

    def test_links_tables_code_fold_outs_and_headings(self):
        out = describe.markup("# Glow\n[docs](https://example.com/a?b=1&c=2)\n\n| a | b |\n|--|--|\n| 1 | 2 |\n\n```py\nx < 1\n```\n\n<details><summary>More</summary>\n\n- **bold** `code`\n\n</details>", "A1", lambda src: None)
        self.assertIn("<h4>Glow</h4>", out)
        self.assertIn('<a href="https://example.com/a?b=1&amp;c=2">docs</a>', out)
        self.assertRegex(out, r'<div class="tbl"><table>[\s\S]*<td>2</td>[\s\S]*</table></div>')
        self.assertIn('<pre><code class="language-py">x &lt; 1\n</code></pre>', out)
        self.assertRegex(out, r'<details id="desc-A1-0"><summary>More</summary>[\s\S]*<strong>bold</strong> <code>code</code>[\s\S]*</details>')

    def test_a_fold_out_starts_on_a_line_of_its_own_and_never_inside_a_link_or_bold_text(self):
        out = describe.markup("[<details>x<summary>y](https://example.com) **<details>z**", "A1", lambda src: None)
        self.assertEqual(tags(out, "details") + tags(out, "summary"), [])
        out = describe.markup("Text\n<details>\n<summary>More</summary>\n\ninside</details>\n\nafter", "A1", lambda src: None)
        self.assertRegex(out, r'<details id="desc-A1-0">\s*<summary>More</summary>\s*<p>inside</details></p>\s*<p>after</p>')

    def test_a_picture_that_cannot_be_shown_is_a_link_and_none_is_a_link_inside_a_link(self):
        show = lambda text, found=None: describe.markup(text, "A1", lambda src: found)
        self.assertEqual(show("![CI](https://example.com/ci.svg)"), '<p><a href="https://example.com/ci.svg">CI</a></p>\n')
        self.assertEqual(show("[![CI](https://example.com/ci.svg)](https://example.com/run)"), '<p><a href="https://example.com/run">CI</a></p>\n')
        self.assertEqual(show("![](docs/gone.png)"), "<p>picture</p>\n")
        self.assertEqual(show("![Glow](https://example.com/g.png)", "img/1.png"), '<p><a href="https://example.com/g.png"><img src="img/1.png" alt="Glow" loading="lazy"></a></p>\n')


class Build(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        repo = self.tmp / "repo"
        git = lambda *args: subprocess.run(["git", "-C", str(repo), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True)
        subprocess.run(["git", "init", "-q", "-b", "main", str(repo)], check=True)
        git("commit", "-q", "--allow-empty", "-m", "base")
        git("checkout", "-q", "-b", "topic")
        (repo / "docs").mkdir()
        (repo / "docs" / "a glow.png").write_bytes(PNG)
        (repo / "docs" / "fake.png").write_text("<script>window.__pwn=1</script>")
        git("add", "-A")
        git("commit", "-q", "-m", "glow")

    def build(self, **node):
        stack = {"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "topic", **node}, {"id": "P", "description": "later", "desc": "<b>x</b>"}]}
        (self.tmp / "stack.json").write_text(json.dumps(stack))
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            build.build(self.tmp / "stack.json", self.tmp / "out.html")
        self.out = out.getvalue()
        return data_of(self.tmp / "out.html")["nodes"], err.getvalue()

    def test_pictures_come_from_the_branch_as_files_beside_the_page(self):
        (a1, _), _ = self.build(description=f"![one](docs/a%20glow.png) ![two]({WEB}docs/a%20glow.png?raw=true)", pictures=[WEB])
        shown = tags(a1["desc"], "img")
        self.assertEqual([s["alt"] for s in shown], ["one", "two"])
        self.assertEqual(len({s["src"] for s in shown}), 1, "the same picture is one file")
        self.assertRegex(shown[0]["src"], r"^img/[0-9a-f]{40}\.png$")
        self.assertEqual((self.tmp / shown[0]["src"]).read_bytes(), PNG)

    def test_what_is_not_a_picture_in_the_branch_is_not_copied(self):
        (a1, _), err = self.build(description=f"![fake](docs/fake.png) ![gone]({WEB}docs/gone.png) ![other](https://example.com/foo/blob/main/x.png) ![out](../stack.json) ![nul](docs/a%00b.png)", pictures=[WEB])
        self.assertEqual(tags(a1["desc"], "img"), [])
        self.assertFalse((self.tmp / "img").exists())
        self.assertIn("docs/fake.png", err)
        self.assertIn("docs/gone.png", err)
        self.assertIn("docs/a%00b.png", err)

    def test_the_build_names_the_pictures_of_this_page_only(self):
        (a1, _), _ = self.build(description="![one](docs/a%20glow.png) ![two](docs/a%20glow.png)")
        self.assertEqual(self.out, tags(a1["desc"], "img")[0]["src"] + "\n")
        self.build(description="The picture is gone.")
        self.assertEqual(self.out, "", "the file of the build before is still in img/, but it is not of this page")

    def test_the_page_never_takes_html_from_stack_json(self):
        nodes, _ = self.build(desc="<script>window.__pwn=1</script>")
        self.assertEqual([n["desc"] for n in nodes], ["", ""])

    def test_the_description_is_at_the_top_of_the_node(self):
        render = (Path(build.__file__).parent / "js" / "render.js").read_text()
        self.assertRegex(render, r'<div class="node-body">\$\{n\.desc\?`<div class="desc"><h3>Description</h3><div></div></div>`:\'\'\}<div class="verdict"')
        self.assertNotIn("${n.desc}", render, "a description is never joined into the page's own markup, where its nesting could get out (tests/describe.js)")

    def test_a_page_over_the_artifact_limit_is_warned_about(self):
        _, err = self.build()
        self.assertNotIn("16 MiB", err)
        with unittest.mock.patch.object(build, "LIMIT", 1000):
            _, err = self.build()
        self.assertRegex(err, r"out\.html is [\d.]+ MiB, over the .* an artifact")


if __name__ == "__main__":
    unittest.main()
