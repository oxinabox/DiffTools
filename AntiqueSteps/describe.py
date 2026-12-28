"""A node's description: Markdown, often written by someone else, into HTML that is safe to put in the page.
What markdown-it writes itself is safe (it escapes all text). The rules below are the three ways round it: raw HTML, addresses and pictures.
The tags may still be nested wrongly, so the page parses each description by itself (render.js, fillDesc)."""

import html
import itertools
import re
import sys
from pathlib import Path

try:
    from markdown_it import MarkdownIt
except ImportError as error:
    sys.exit(f"build.py: markdown-it-py cannot be imported ({error}). In {Path(__file__).resolve().parent} run: "
             "poetry install && poetry run python build.py STACK.json OUT.html")

WEB = re.compile(r"(?i)(https?://|mailto:)")


def markup(text, node_id, picture):
    """`picture(address)` is the file to show for a picture's address, or None: then its alt text is shown, as a link if the address is on the web."""
    if not text:
        return ""
    ids = itertools.count()  # the page keeps a fold-out open by its id

    def raw(tokens, i, options, env):
        # only these four exact tags; any other HTML shows as the text it is
        parts = re.split(r"(</?(?:details|summary)>)", tokens[i].content)
        return "".join(f'<details id="desc-{node_id}-{next(ids)}">' if part == "<details>" else part if k % 2 else html.escape(part) for k, part in enumerate(parts))

    def link(tokens, i, options, env):
        if not WEB.match(tokens[i].attrs["href"]):
            tokens[i].attrs = {}
        return md.renderer.renderToken(tokens, i, options, env)

    def image(tokens, i, options, env):
        src, alt = tokens[i].attrs["src"], html.escape(tokens[i].content)
        name = picture(src)
        shown = f'<img src="{name}" alt="{alt}" loading="lazy">' if name else alt or "picture"
        before = [t.type for t in tokens[:i]]
        in_link = before.count("link_open") > before.count("link_close")
        return f'<a href="{html.escape(src)}">{shown}</a>' if WEB.match(src) and not in_link else shown

    md = MarkdownIt("commonmark", {"html": True, "breaks": True}).enable("table")
    md.renderer.rules.update({
        "html_block": raw,
        # inside a line, so perhaps inside a link: only the end of a fold-out, as in `last words</details>`
        "html_inline": lambda tokens, i, *_: tokens[i].content if tokens[i].content in ("</details>", "</summary>") else html.escape(tokens[i].content),
        "link_open": link, "image": image,
        # the page has its own h1 to h3, and a wide table scrolls in its box
        "heading_open": lambda *_: "<h4>", "heading_close": lambda *_: "</h4>\n",
        "table_open": lambda *_: '<div class="tbl"><table>\n', "table_close": lambda *_: "</table></div>\n"})
    return md.render(text)
