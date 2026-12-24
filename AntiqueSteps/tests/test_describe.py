import json
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

import build
import describe
from tests.page_data import data_of

PNG = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x07\0\0\0\x05 kryptonite"  # 7 x 5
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


def test_hostile_text_brings_in_no_tag_attribute_or_address_but_the_known_ones():
    out = describe.markup(HOSTILE, "PR1", lambda src: "img/p.png" if src == "docs/p.png" else None)
    for tag, attrs in tags(out):
        assert tag in ALLOWED
        assert set(attrs) <= ALLOWED[tag], f"{tag} {attrs}"
        assert re.match(r"https?://", attrs.get("href", "https://"))
        assert attrs.get("src", "img/p.png") == "img/p.png"
        assert re.fullmatch(r"text-align:\w+", attrs.get("style", "text-align:left"))
        assert re.fullmatch(r"desc-PR1-\d+", attrs.get("id", "desc-PR1-0"))
        assert tag != "div" or attrs.get("class", "tbl") == "tbl"
    assert "&lt;script&gt;window.__pwn=1&lt;/script&gt;" in out, "raw HTML is shown as text, not dropped"


def test_links_tables_code_fold_outs_and_headings():
    out = describe.markup("# Glow\n[docs](https://example.com/a?b=1&c=2)\n\n| a | b |\n|--|--|\n| 1 | 2 |\n\n```py\nx < 1\n```\n\n<details><summary>More</summary>\n\n- **bold** `code`\n\n</details>", "A1", lambda src: None)
    assert "<h4>Glow</h4>" in out
    assert '<a href="https://example.com/a?b=1&amp;c=2">docs</a>' in out
    assert re.search(r'<div class="tbl"><table>[\s\S]*<td>2</td>[\s\S]*</table></div>', out)
    assert '<pre><code class="language-py">x &lt; 1\n</code></pre>' in out
    assert re.search(r'<details id="desc-A1-0"><summary>More</summary>[\s\S]*<strong>bold</strong> <code>code</code>[\s\S]*</details>', out)


def test_a_fold_out_starts_on_a_line_of_its_own_and_never_inside_a_link_or_bold_text():
    out = describe.markup("[<details>x<summary>y](https://example.com) **<details>z**", "A1", lambda src: None)
    assert tags(out, "details") + tags(out, "summary") == []
    out = describe.markup("Text\n<details>\n<summary>More</summary>\n\ninside</details>\n\nafter", "A1", lambda src: None)
    assert re.search(r'<details id="desc-A1-0">\s*<summary>More</summary>\s*<p>inside</details></p>\s*<p>after</p>', out)


def test_a_picture_that_cannot_be_shown_is_a_link_and_none_is_a_link_inside_a_link():
    def show(text, found=None):
        return describe.markup(text, "A1", lambda src: found)
    assert show("![CI](https://example.com/ci.svg)") == '<p><a href="https://example.com/ci.svg">CI</a></p>\n'
    assert show("[![CI](https://example.com/ci.svg)](https://example.com/run)") == '<p><a href="https://example.com/run">CI</a></p>\n'
    assert show("![](docs/gone.png)") == "<p>picture</p>\n"
    assert show("![Glow](https://example.com/g.png)", "img/1.png") == '<p><a href="https://example.com/g.png"><img src="img/1.png" alt="Glow" loading="lazy"></a></p>\n'


@pytest.fixture
def built(tmp_path, capsys):
    """built(**node): build a page of node A1, on a branch that holds a picture but does not change it (its diff would show it), and pending P; the two nodes in the page, stdout and stderr."""
    repo = tmp_path / "repo"

    def git(*args):
        subprocess.run(["git", "-C", str(repo), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True)
    subprocess.run(["git", "init", "-q", "-b", "main", str(repo)], check=True)
    (repo / "docs").mkdir()
    (repo / "docs" / "a glow.png").write_bytes(PNG)
    (repo / "docs" / "fake.png").write_text("<script>window.__pwn=1</script>")
    git("add", "-A")
    git("commit", "-q", "-m", "glow")
    git("checkout", "-q", "-b", "topic")
    git("commit", "-q", "--allow-empty", "-m", "more")

    def make(**node):
        stack = {"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "topic", **node}, {"id": "P", "description": "later", "desc": "<b>x</b>"}]}
        (tmp_path / "stack.json").write_text(json.dumps(stack))
        build.build(tmp_path / "stack.json", tmp_path / "out.html")
        return data_of(tmp_path / "out.html")["nodes"], *capsys.readouterr()
    return make


def test_pictures_come_from_the_branch_as_files_beside_the_page(built, tmp_path):
    (a1, _), _, _ = built(description=f"![one](docs/a%20glow.png) ![two]({WEB}docs/a%20glow.png?raw=true)", pictures=[WEB])
    shown = tags(a1["desc"], "img")
    assert [s["alt"] for s in shown] == ["one", "two"]
    assert len({s["src"] for s in shown}) == 1, "the same picture is one file"
    assert re.fullmatch(r"img/[0-9a-f]{40}\.png", shown[0]["src"])
    assert (tmp_path / shown[0]["src"]).read_bytes() == PNG


def test_what_is_not_a_picture_in_the_branch_is_not_copied(built, tmp_path):
    (a1, _), _, err = built(description=f"![fake](docs/fake.png) ![gone]({WEB}docs/gone.png) ![other](https://example.com/foo/blob/main/x.png) ![out](../stack.json) ![nul](docs/a%00b.png)", pictures=[WEB])
    assert tags(a1["desc"], "img") == []
    assert not (tmp_path / "img").exists()
    for path in ("docs/fake.png", "docs/gone.png", "docs/a%00b.png"):
        assert path in err


def test_the_build_names_the_pictures_of_this_page_only(built):
    (a1, _), out, _ = built(description="![one](docs/a%20glow.png) ![two](docs/a%20glow.png)")
    assert out == tags(a1["desc"], "img")[0]["src"] + "\n"
    _, out, _ = built(description="The picture is gone.")
    assert out == "", "the file of the build before is still in img/, but it is not of this page"


def test_the_page_never_takes_html_from_stack_json(built):
    nodes, _, _ = built(desc="<script>window.__pwn=1</script>")
    assert [n["desc"] for n in nodes] == ["", ""]


def test_the_description_is_at_the_top_of_the_node():
    render = (Path(build.__file__).parent / "js" / "render.js").read_text()
    assert """<div class="node-body">${n.desc?`<div class="desc"><h3>Description</h3><div></div></div>`:''}<div class="verdict\"""" in render
    assert "${n.desc}" not in render, "a description is never joined into the page's own markup, where its nesting could get out (tests/describe.js)"


def test_a_page_over_the_artifact_limit_is_warned_about(built, monkeypatch):
    assert "16 MiB" not in built()[2]
    monkeypatch.setattr(build, "LIMIT", 1000)
    assert re.search(r"out\.html is [\d.]+ MiB, over the .* an artifact", built()[2])
