#!/usr/bin/env python3
"""Build an AntiqueSteps page: `build.py stack.json out.html [--notes notes.json] [--node A1]`.
Commits and diffs come from git (gitread.py); the diff parser and move finder are shared/diff.js, as in BrightFlow."""

import argparse
import html
import json
import sys
from pathlib import Path

import gitread
import syntax
from modules import DEFAULT, REFUSED, listing, modules, theme_files
from stack import validate

HERE = Path(__file__).parent
# Explicit lists, never a glob: the order is the cascade for CSS, and what may use what at load time for JS.
CSS = [HERE / "css" / name for name in ("base.css", "diagram.css", "review.css", "comments.css", "verdict.css", "marks.css")]
JS = [HERE.parent / "shared" / "diff.js"] + [HERE / "js" / name for name in (
    "line.js", "cards.js", "files.js", "stack.js", "verdict.js", "mark.js", "db.js", "store.js", "render.js", "diagram.js", "ribbons.js", "writes.js", "comments.js", "verdicts.js", "marks.js", "ui.js")]


def assemble(data, css=CSS, js=JS):
    """The page: skeleton, CSS (structural files, then every theme) and JS modules, and the data; `data["theme"]` is the theme it opens in."""
    data = {"theme": DEFAULT, "themes": listing(), **data}
    # modules go in first, so a placeholder-like string in the title or the data is not replaced
    page = (HERE / "page.html").read_text().replace("/*CSS*/", modules(css, r"(?i)</style") + "\n" + modules(theme_files(), REFUSED))
    page = page.replace("<!--THEME-->", data["theme"])
    page = page.replace("/*JS*/", modules(js, r"(?i)</script|<!--"))
    page = page.replace("<!--TITLE-->", html.escape(data["title"]))
    # escaping < keeps any diff or file text from closing the script element
    return page.replace("<!--DATA-->", '<script type="application/json" id="data">' + json.dumps(data).replace("<", "\\u003c") + "</script>")


def build(stack_path, out_path, notes_path=None, selected=None):
    stack_path = Path(stack_path)
    stack = json.loads(stack_path.read_text())
    validate(stack, selected, [t["id"] for t in listing()])
    repo, nodes, blobs = str(stack_path.parent / stack["repo"]), {n["id"]: n for n in stack["nodes"]}, {}
    for n in stack["nodes"]:
        n["pending"] = "branch" not in n  # a step with no branch yet: drawn, nothing to review
        if n["pending"]:
            continue
        # diffed against its parent as it was when the branch last took it in, or, with several parents (a merge), the merge of them as they were
        # then: what a parent got since is not something this node removed
        bases = [nodes[p]["branch"] for p in n.get("parents", [])] or [stack["main"]]
        n["base"] = " + ".join(bases)
        n["tip"] = gitread.git(repo, "rev-parse", n["branch"]).strip()
        # --all: a parent and the branch have two best merge bases when both merged the same branch
        left_at = list(dict.fromkeys(at for b in bases for at in gitread.git(repo, "merge-base", "--all", n["tip"], b).split()))
        # by name while a parent has not moved: conflict markers show what git is given
        tips = {gitread.git(repo, "rev-parse", b + "^{commit}").strip(): b for b in bases}
        old_side = gitread.merged_tree(repo, [tips.get(at, at) for at in left_at]) if len(left_at) > 1 else left_at[0]
        n["diff"], n["files"], n["olds"], n["generated"], n["widths"] = gitread.diff(repo, blobs, f"node {n['id']}", old_side, n["tip"])
        n["commits"] = gitread.commits(repo, blobs, n["id"], n["branch"], bases)
        shown = {c["sha"] for c in n["commits"] if c["diff"]}  # to git, all empty commits are the same
        n["also"] = [[b, k] for b in bases if (k := gitread.also_in(repo, n["tip"], b, shown))]
        for b, k in n["also"]:
            other = f"; or give that parent's node, as its branch, the commit {n['branch']} was made from" if n.get("parents") else ""
            print(f"build.py: node {n['id']}: {k} of its {len(n['commits'])} commits {'seems' if k == 1 else 'seem'} to be in {b} too, with another id, so some of the changes it shows may not be its own. "
                  f"If {b} was rewritten (a rebase, say), rebase {n['branch']} on it and check the result{other}.", file=sys.stderr)
    built = [n for n in stack["nodes"] if not n["pending"]]
    data = {"title": stack.get("title", "Branch stack"), "intro": stack.get("intro", ""), "main": stack["main"], "nodes": stack["nodes"],
            "selected": selected or next((n["id"] for n in built), None), "theme": stack.get("theme", DEFAULT), "notes": json.loads(Path(notes_path).read_text()) if notes_path else [],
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
