#!/usr/bin/env python3
"""Build an AntiqueSteps page: `build.py stack.json out.html [--notes notes.json] [--node A1]`.
Commits and diffs come from git (gitread.py); the diff parser and move finder are shared/diff.js."""

import argparse
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote

import describe
import gitread
import layout
import syntax
from modules import DEFAULT, REFUSED, listing, modules, theme_files
from stack import validate

HERE = Path(__file__).parent
LIMIT = 16 * 2**20  # bytes: the largest page an artifact takes
# Explicit lists, never a glob: the order is the cascade for CSS, and what may use what at load time for JS.
CSS = [HERE / "css" / name for name in ("base.css", "diagram.css", "review.css", "comments.css", "verdict.css")]
JS = [HERE.parent / "shared" / "diff.js"] + [HERE / "js" / name for name in (
    "line.js", "cards.js", "files.js", "stack.js", "verdict.js", "db.js", "store.js", "render.js", "diagram.js", "ribbons.js", "comments.js", "verdicts.js", "ui.js")]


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


def picture(repo, node, addresses, src, folder, known):
    """The file for a picture in a node's description, also added to `known` (gitread.picture): a path in the repo, or a web address under one of `addresses`; read at the node's tip."""
    path = re.split(r"[?#]", src)[0]
    path = next((path[len(a):] for a in addresses if path.startswith(a)), path)
    if re.match(r"[a-zA-Z][\w+.-]*:|/", path):
        return None  # elsewhere on the web, which a published page cannot load
    found = known.get(gitread.picture(repo, f"{node['tip']}:{unquote(path)}", folder, known)) or {"why": f"This is not a PNG, JPEG, GIF or WebP in {node['branch']}, so the description does not show it."}
    if "why" in found:
        print(f"build.py: node {node['id']}: {path}: {found['why']}", file=sys.stderr)
    return found.get("src")


def changed_pictures(repo, folder, pics, known):
    """Of a diff's `pics` (gitread.diff), the sections that are a picture on one side at least, as {number: [old blob id, new blob id]}, now in `known`."""
    kept = {}
    for i, (path, old, new) in pics.items():
        for blob in (old, new):
            if blob is None or blob in known:
                continue
            gitread.picture(repo, blob, folder, known)
            if known[blob] and "why" in known[blob]:
                print(f"build.py: {path}: {known[blob]['why']}", file=sys.stderr)
        if known.get(old) or known.get(new):
            kept[i] = [old, new]
    return kept


def line_table(blobs):
    """The file texts as a list of their distinct lines, and {blob: [start, count, start, count...]}, runs of that list (js/files.js, linesOf).
    A file is in the page once for each commit that changed it, and nearly all its lines are the same each time."""
    ids, table = {}, {}
    for blob, text in blobs.items():
        runs = table[blob] = []
        for line in text.split("\n"):  # not splitlines: a lone CR or a U+2028 is part of its line
            i = ids.setdefault(line, len(ids))
            if runs and runs[-2] + runs[-1] == i:
                runs[-1] += 1
            else:
                runs += [i, 1]
    return list(ids), table


def build(stack_path, out_path, notes_path=None, selected=None):
    stack_path = Path(stack_path)
    stack = json.loads(stack_path.read_text())
    validate(stack, selected, [t["id"] for t in listing()])
    repo, nodes, blobs, pictures = str(stack_path.parent / stack["repo"]), {n["id"]: n for n in stack["nodes"]}, {}, {}
    for n in stack["nodes"]:
        n["pending"] = "branch" not in n  # a step with no branch yet: drawn, nothing to review
        description, addresses = n.pop("description", ""), n.pop("pictures", [])
        n["desc"] = ""  # the page puts it in as HTML, so it is never what stack.json says
        if n["pending"]:
            continue
        # a node with several parents (a merge) diffs against the merge of their branches
        bases = [nodes[p]["branch"] for p in n.get("parents", [])] or [stack["main"]]
        n["base"] = " + ".join(bases)
        n["tip"] = gitread.git(repo, "rev-parse", n["branch"]).strip()
        old_side = gitread.merged_tree(repo, bases) if len(bases) > 1 else gitread.git(repo, "merge-base", bases[0], n["tip"]).strip()
        n["diff"], n["files"], n["olds"], n["generated"], n["widths"], n["pics"] = gitread.diff(repo, blobs, f"node {n['id']}", old_side, n["tip"])
        n["commits"] = gitread.commits(repo, blobs, n["id"], n["branch"], bases)
        n["desc"] = describe.markup(description, n["id"], lambda src: picture(repo, n, addresses, src, Path(out_path).parent, pictures))
    built = [n for n in stack["nodes"] if not n["pending"]]
    lines, table = line_table(blobs)
    data = {"title": stack.get("title", "Branch stack"), "intro": stack.get("intro", ""), "main": stack["main"], "nodes": stack["nodes"],
            "selected": selected or next((n["id"] for n in built), None), "theme": stack.get("theme", DEFAULT), "notes": json.loads(Path(notes_path).read_text()) if notes_path else [],
            "lines": lines, "blobs": table, "syntax": {}}
    # the whole diffs first, so that they have their pictures if there is no room for all
    for d in built + [c for n in built for c in n["commits"]]:
        d["pics"] = changed_pictures(repo, Path(out_path).parent, d["pics"], pictures)
        for i, both in d["pics"].items():  # as wide as its pictures side by side, at 8 pixels a character
            d["widths"][i] = layout.box_width([sum((pictures.get(blob) or {}).get("w", 0) for blob in set(both)) // 8])
        for path, blob in [*d["files"].items(), *d["olds"].values()]:
            # by path, then blob: the path picks the lexer, so the same bytes under another extension differ
            if blob not in data["syntax"].setdefault(path, {}):
                data["syntax"][path][blob] = syntax.highlight(path, blobs[blob] if blob in blobs else gitread.git(repo, "cat-file", "blob", blob))
    data["pictures"] = {blob: found for blob, found in pictures.items() if found}
    Path(out_path).write_text(assemble(data))
    for name in sorted(p["src"] for p in data["pictures"].values() if "src" in p):
        print(name)  # what to publish beside the page: img/ may also hold pictures of an earlier build
    if (size := Path(out_path).stat().st_size) > LIMIT:
        print(f"build.py: {out_path} is {size / 2**20:.1f} MiB, over the {LIMIT / 2**20:.0f} MiB an artifact page may be: put fewer nodes in a page", file=sys.stderr)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("stack")
    ap.add_argument("out")
    ap.add_argument("--notes")
    ap.add_argument("--node", help="the node id shown at load; default the first node with a branch")
    a = ap.parse_args()
    build(a.stack, a.out, a.notes, a.node)
