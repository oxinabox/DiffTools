#!/usr/bin/env python3
"""Build an AntiqueSteps page: `build.py stack.json out.html [--notes notes.json] [--nodes A1,B2]`.

Commits and diffs come from git; the diff parser and move finder are BrightFlow's, lifted from its page.
"""

import argparse
import html
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).parent


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def brightflow_diff_js():
    page = (HERE.parent / "BrightFlow" / "page.html").read_text()
    start, end = page.find("const parse="), page.find("const cls=")
    if start < 0 or end < start:
        raise SystemExit("BrightFlow/page.html no longer has `const parse=` ... `const cls=`")
    return page[start:end]


def parseable(diff, where):
    # BrightFlow's parser reads the path after the first " b/" of an unquoted header
    if re.search(r'^diff --git (".*|.* b/.* b/.*)$', diff, re.M):
        raise SystemExit(f"{where}: file names git quotes, or that contain ' b/', are not supported")
    return diff


def diff(repo, blobs, where, *span):
    """`git diff SPAN`, and {path: blob id} of each changed file's new side, whose text goes into `blobs` once."""
    text = parseable(git(repo, "diff", "--no-color", "--full-index", *span), where)
    files, path = {}, None
    for line in text.splitlines():
        if line.startswith("diff --git "):
            path = line.split(" b/", 1)[1]
        elif line.startswith("index ") and path:
            new = line.split()[1].split("..")[1]
            if new.strip("0"):  # all zeros: the file was deleted
                files[path] = new
        elif line.startswith("Binary files "):
            files.pop(path, None)
    for blob in files.values():
        if blob not in blobs:
            blobs[blob] = git(repo, "cat-file", "blob", blob)
    return text, files


def merged_tree(repo, branches):
    """The tree a merge of `branches` would have, conflict markers included; merged two at a time."""
    tree = branches[0]
    for i, branch in enumerate(branches[1:], 1):
        base = git(repo, "merge-base", branch, *branches[:i]).strip()
        run = subprocess.run(["git", "-C", repo, "merge-tree", "--write-tree", f"--merge-base={base}", tree, branch], capture_output=True, text=True)
        if run.returncode not in (0, 1):  # 1 means conflicts; the tree is still written
            raise SystemExit(f"git merge-tree --write-tree failed for {branches} (needs git 2.42+): {run.stderr.strip()}")
        tree = run.stdout.split("\n", 1)[0]
    return tree


def commits(repo, blobs, node_id, branch, bases):
    log = git(repo, "log", "--reverse", "--date=format:%Y-%m-%d %H:%M", "--format=%H%x1f%s%x1f%ad", branch, "--not", *bases)
    found = []
    for line in log.splitlines():
        sha, subject, date = line.split("\x1f")
        # first parent, so a merge commit shows what it brought into this branch
        text, files = diff(repo, blobs, f"node {node_id} commit {sha[:9]}", f"{sha}^1", sha)
        found.append({"sha": sha, "subject": subject, "date": date, "diff": text, "files": files})
    return found


def build(stack_path, out_path, notes_path=None, selected=None):
    stack_path = Path(stack_path)
    stack = json.loads(stack_path.read_text())
    # values starting with "-" would reach git as options
    if stack["repo"].startswith("-") or stack["main"].startswith("-"):
        raise SystemExit("repo and main must not start with '-'")
    repo = str(stack_path.parent / stack["repo"])
    nodes = {n["id"]: n for n in stack["nodes"]}
    if len(nodes) < len(stack["nodes"]):
        raise SystemExit("node ids must be unique")
    # every node is checked before any git call, as a node's bases come from its parents' branches
    for n in stack["nodes"]:
        n["pending"] = "branch" not in n  # a step with no branch yet: drawn, nothing to review
        if not re.fullmatch(r"[A-Za-z0-9-]+", n["id"]):
            raise SystemExit(f"node id {n['id']!r}: use only ASCII letters, digits and hyphens")
        if n.get("branch", "").startswith("-"):
            raise SystemExit(f"node {n['id']}: branch {n['branch']!r} must not start with '-'")
        if unknown := set(n.get("parents", [])) - nodes.keys():
            raise SystemExit(f"node {n['id']} has unknown parents {unknown}")
        if not n["pending"] and (pending := [p for p in n.get("parents", []) if "branch" not in nodes[p]]):
            raise SystemExit(f"node {n['id']} has a branch but its parents {pending} are pending, so it has nothing to diff against")
    real = [n["id"] for n in stack["nodes"] if not n["pending"]]
    if unknown := set(selected or []) - set(real):
        raise SystemExit(f"--nodes has unknown or pending ids {unknown}")
    blobs = {}
    for n in stack["nodes"]:
        if n["pending"]:
            continue
        # a node with several parents (a merge) diffs against the merge of their branches
        bases = [nodes[p]["branch"] for p in n.get("parents", [])] or [stack["main"]]
        n["base"] = " + ".join(bases)
        n["tip"] = git(repo, "rev-parse", n["branch"]).strip()
        span = [merged_tree(repo, bases), n["branch"]] if len(bases) > 1 else [f"{bases[0]}...{n['branch']}"]
        n["diff"], n["files"] = diff(repo, blobs, f"node {n['id']}", *span)
        n["commits"] = commits(repo, blobs, n["id"], n["branch"], bases)
    data = {
        "title": stack.get("title", "Branch stack"),
        "intro": stack.get("intro", ""),
        "main": stack["main"],
        "nodes": stack["nodes"],
        "selected": selected or real,
        "notes": json.loads(Path(notes_path).read_text()) if notes_path else [],
        "blobs": blobs,
    }
    page = (HERE / "page.html").read_text()
    page = page.replace("<!--TITLE-->", html.escape(data["title"]))
    page = page.replace("/*BRIGHTFLOW*/", brightflow_diff_js())
    # escaping < keeps any diff or file text from closing the script element
    page = page.replace("<!--DATA-->", '<script type="application/json" id="data">' + json.dumps(data).replace("<", "\\u003c") + "</script>")
    Path(out_path).write_text(page)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("stack")
    ap.add_argument("out")
    ap.add_argument("--notes")
    ap.add_argument("--nodes", help="comma-separated node ids selected at load; default all")
    a = ap.parse_args()
    build(a.stack, a.out, a.notes, a.nodes and a.nodes.split(","))
