#!/usr/bin/env python3
"""Build an AntiqueSteps page: `build.py stack.json out.html [--notes notes.json] [--node A1]`.
Commits and diffs come from git (gitread.py); the diff parser and move finder are shared/diff.js, as in BrightFlow."""

import argparse
import html
import json
import re
import sys
from pathlib import Path

import gitread
import syntax
from stack import validate

HERE = Path(__file__).parent
# Explicit lists, never a glob: the order is the cascade for CSS, and what may use what at load time for JS.
CSS = [HERE / "css" / name for name in ("base.css", "diagram.css", "review.css")]
JS = [HERE.parent / "shared" / "diff.js"] + [HERE / "js" / name for name in (
    "line.js", "files.js", "stack.js", "store.js", "render.js", "diagram.js", "ribbons.js", "ui.js")]


def modules(paths, closing):
    """The files' text, joined as written; a file holding `closing` (a regex) would end its element early, so it is refused."""
    texts = [path.read_text() for path in paths]
    for path, text in zip(paths, texts):
        if re.search(closing, text):
            raise SystemExit(f"{path} holds {re.search(closing, text).group(0)!r}, which would end its element early")
    return "\n".join(texts)  # a newline between files, so a last-line comment cannot swallow the next file


def assemble(data, css=CSS, js=JS):
    """The page: skeleton, CSS and JS modules, and the data."""
    # modules go in first, so a placeholder-like string in the title or the data is not replaced
    page = (HERE / "page.html").read_text().replace("/*CSS*/", modules(css, r"(?i)</style"))
    page = page.replace("/*JS*/", modules(js, r"(?i)</script|<!--"))
    page = page.replace("<!--TITLE-->", html.escape(data["title"]))
    # escaping < keeps any diff or file text from closing the script element
    return page.replace("<!--DATA-->", '<script type="application/json" id="data">' + json.dumps(data).replace("<", "\\u003c") + "</script>")


def build(stack_path, out_path, notes_path=None, selected=None):
    stack_path = Path(stack_path)
    stack = json.loads(stack_path.read_text())
    validate(stack, selected)
    repo, nodes, blobs = str(stack_path.parent / stack["repo"]), {n["id"]: n for n in stack["nodes"]}, {}
    for n in stack["nodes"]:
        n["pending"] = "branch" not in n  # a step with no branch yet: drawn, nothing to review
        if n["pending"]:
            continue
        # a node with several parents (a merge) diffs against the merge of their branches
        bases = [nodes[p]["branch"] for p in n.get("parents", [])] or [stack["main"]]
        n["base"] = " + ".join(bases)
        n["tip"] = gitread.git(repo, "rev-parse", n["branch"]).strip()
        old_side = gitread.merged_tree(repo, bases) if len(bases) > 1 else gitread.git(repo, "merge-base", bases[0], n["tip"]).strip()
        n["diff"], n["files"], n["olds"], n["generated"], n["widths"] = gitread.diff(repo, blobs, f"node {n['id']}", old_side, n["tip"])
        n["commits"] = gitread.commits(repo, blobs, n["id"], n["branch"], bases)
    built = [n for n in stack["nodes"] if not n["pending"]]
    data = {"title": stack.get("title", "Branch stack"), "intro": stack.get("intro", ""), "main": stack["main"], "nodes": stack["nodes"],
            "selected": selected or next((n["id"] for n in built), None), "notes": json.loads(Path(notes_path).read_text()) if notes_path else [],
            "blobs": blobs, "syntax": {}}
    if syntax.pygments is None:
        print("build.py: Pygments is not installed, so the page has no syntax highlighting (pip install pygments)", file=sys.stderr)
    else:
        for d in built + [c for n in built for c in n["commits"]]:
            for path, blob in [*d["files"].items(), *d["olds"].values()]:
                # by path, then blob: the path picks the lexer, so the same bytes under another extension differ
                if blob not in data["syntax"].setdefault(path, {}):
                    data["syntax"][path][blob] = syntax.highlight(path, blobs[blob] if blob in blobs else gitread.git(repo, "cat-file", "blob", blob))
    Path(out_path).write_text(assemble(data))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("stack")
    ap.add_argument("out")
    ap.add_argument("--notes")
    ap.add_argument("--node", help="the node id shown at load; default the first node with a branch")
    a = ap.parse_args()
    build(a.stack, a.out, a.notes, a.node)
