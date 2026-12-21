#!/usr/bin/env python3
"""Build an AntiqueSteps page: `build.py stack.json out.html [--notes notes.json] [--nodes A1,B2]`.

Commits and diffs come from git; the diff parser and move finder are shared/diff.js, as in BrightFlow.
"""

import argparse
import html
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import linguist

try:
    import pygments.lexers
    import pygments.util
    from pygments.lexer import inherit
    from pygments.token import Comment, Keyword, Token

    class DyadLexer(pygments.lexers.ModelicaLexer):
        """Modelica, plus Dyad's # comments and the Dyad keywords Modelica lacks."""
        tokens = {"whitespace": [(r"#[^\n]*", Comment.Single), inherit],
                  "root": [(r"(analysis|case|component|enum|metadata|potential|relations|structural|switch|variable)\b", Keyword.Reserved),
                           inherit]}
except ImportError:
    pygments = None

HERE = Path(__file__).parent
# Explicit lists, never a glob: the order is the cascade for CSS, and what may use what at load time for JS.
CSS = [HERE / "css" / name for name in ("base.css", "diagram.css", "review.css")]
JS = [HERE / "js" / "store.js", HERE.parent / "shared" / "diff.js"] + [HERE / "js" / name for name in (
    "rowfmt.js", "line.js", "render.js", "diagram.js", "ribbons.js", "ui.js")]


def modules(paths, closing):
    """The files' text, joined as written. A file that holds `closing` (a regex for what ends the element) would end the
    page's <style> or <script> early, so it is refused."""
    texts = [path.read_text() for path in paths]
    for path, text in zip(paths, texts):
        if re.search(closing, text):
            raise SystemExit(f"{path} holds {re.search(closing, text).group(0)!r}, which would end its element early")
    return "".join(texts)


def assemble(data, css=CSS, js=JS):
    """The page: skeleton, CSS and JS modules, and the data."""
    # modules go in first, so a placeholder-like string in the title or the data is not replaced
    page = (HERE / "page.html").read_text().replace("/*CSS*/", modules(css, r"(?i)</style"))
    page = page.replace("/*JS*/", modules(js, r"(?i)</script|<!--"))
    page = page.replace("<!--TITLE-->", html.escape(data["title"]))
    # escaping < keeps any diff or file text from closing the script element
    return page.replace("<!--DATA-->", '<script type="application/json" id="data">' + json.dumps(data).replace("<", "\\u003c") + "</script>")


def git(repo, *args):
    run = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(f"git {' '.join(args)} failed in {repo}: {run.stderr.strip()}")
    return run.stdout


def parseable(diff, where):
    # BrightFlow's parser reads the path after the first " b/" of an unquoted header
    if re.search(r'^diff --git (".*|.* b/.* b/.*)$', diff, re.M):
        raise SystemExit(f"{where}: file names git quotes, or that contain ' b/', are not supported")
    return diff


def generated_by_attribute(repo, source, paths):
    """{path: True, False or None (unspecified)} from the linguist-generated attribute in .gitattributes at `source`."""
    if not paths:
        return {}
    # Only the committed .gitattributes count: asked from an empty repo that borrows this one's objects, so this clone's
    # info/attributes and its config's core.attributesFile are not read; -c and GIT_ATTR_NOSYSTEM drop the global and
    # system attribute files.
    objects = git(repo, "rev-parse", "--path-format=absolute", "--git-path", "objects").strip()
    object_format = git(repo, "rev-parse", "--show-object-format").strip()  # sha1 or sha256: the empty repo must match
    # A partial clone may lack the .gitattributes blobs, which the empty repo cannot fetch and would read as no attributes:
    # read them here, so git fetches them or fails.
    for entry in git(repo, "ls-tree", "-r", "-z", source).split("\0"):
        if entry.endswith("\t.gitattributes") or entry.endswith("/.gitattributes"):
            git(repo, "cat-file", "blob", entry.split()[2])
    with tempfile.TemporaryDirectory() as empty:
        subprocess.run(["git", "init", "-q", "--bare", "--template=", f"--object-format={object_format}", empty], check=True)
        run = subprocess.run(["git", "-C", empty, "-c", "core.attributesFile=/dev/null", "check-attr", f"--source={source}", "-z", "--stdin",
                              "linguist-generated"], input="\0".join(paths), capture_output=True, text=True,
                             env={**os.environ, "GIT_ATTR_NOSYSTEM": "1", "GIT_ALTERNATE_OBJECT_DIRECTORIES": objects})
    if run.returncode:
        raise SystemExit(f"git check-attr --source failed (needs git 2.40+): {run.stderr.strip()}")
    out = run.stdout.split("\0")
    return {path: {"set": True, "true": True, "unset": False, "false": False}.get(value) for path, value in zip(out[0::3], out[2::3])}


def diff(repo, blobs, where, old_side, new_side):
    """`git diff OLD_SIDE NEW_SIDE`, {path: blob id} of each changed file's new side, whose text goes into `blobs` once,
    and {path: [old path, blob id]} of its old side (the paths differ on a rename or copy), and the generated files,
    which are in neither and whose lines are cut when they are deleted. The new side's .gitattributes decide what is
    generated, or the old side's for a deleted file."""
    # no external diff or textconv drivers: they are commands from the repo's config, and would run at build
    text = parseable(git(repo, "diff", "--no-color", "--no-ext-diff", "--no-textconv", "--full-index", old_side, new_side), where)
    sides, binary, deleted, sources, path = {}, set(), set(), {}, None  # binary also holds submodules: neither has text lines
    for line in text.splitlines():
        if line.startswith("diff --git "):
            path = line.split(" b/", 1)[1]
            sides[path] = ("0", "0")
        elif line.startswith("index ") and path:
            sides[path] = tuple(line.split()[1].split(".."))
        elif line.startswith(("rename from ", "copy from ")) and path:
            sources[path] = line.split(" from ", 1)[1]  # the old side's path, whose lexer its rows need
        elif line.startswith("deleted file mode ") and path:
            deleted.add(path)  # from the header: a pure rename or mode change has no index line, so all-zero ids
        elif line.startswith("new file mode ") and path:
            deleted.discard(path)  # a type change (symlink to file) is a deleted section then a new one for one path
        if line.startswith("Binary files ") or re.match(r"(index \S+|(new file|deleted file|old|new) mode) 160000$", line):
            binary.add(path)  # 160000: a submodule, whose ids are commits in another repo, not blobs
    attribute = {**generated_by_attribute(repo, new_side, [path for path in sides if path not in deleted]),
                 **generated_by_attribute(repo, old_side, list(deleted))}
    files, olds, generated = {}, {}, []
    for path, (old, new) in sides.items():
        # all zeros: no such side, so a deleted file's markers are read from its old side; both all zeros: no index line
        # (a pure rename or mode change), so they are read from the new side by path
        blob = new if new.strip("0") else old if old.strip("0") else f"{new_side}:{path}"
        content = git(repo, "cat-file", "blob", blob) if path not in binary else ""
        if attribute[path] or attribute[path] is None and linguist.generated(path, content):
            generated.append(path)
        elif path not in binary:
            if new.strip("0"):
                files[path] = new
                blobs.setdefault(new, content)
            if old.strip("0"):
                olds[path] = [sources.get(path, path), old]
    # a deleted generated file keeps only its header lines: the page shows its name, and none of its lines
    text = "".join(re.sub(r"(?ms)^(--- |Binary files ).*", "", section) if section.startswith("diff --git ")
                   and section.split("\n", 1)[0].split(" b/", 1)[1] in deleted.intersection(generated) else section
                   for section in re.split(r"(?m)^(?=diff --git )", text))
    return text, files, olds, generated


# Pygments token types, most specific first, and the page's class letter for each; other tokens are plain.
SYNTAX = [(Token.Comment, "c"), (Token.Literal.String, "s"), (Token.Literal.Number, "n"), (Token.Keyword.Constant, "n"),
          (Token.Name.Constant, "n"), (Token.Keyword.Type, "b"), (Token.Keyword, "k"), (Token.Name.Builtin, "b"),
          (Token.Name.Class, "b"), (Token.Name.Attribute, "b"), (Token.Name.Tag, "k"), (Token.Name.Function, "f"),
          (Token.Name.Decorator, "f")] if pygments else []


def highlight(path, text):
    """The file's syntax classes, a line per line: runs of a class letter ('.' for plain) and a length in UTF-16 units,
    as the page counts. The whole file is lexed, so strings and comments over several lines are right. '' when the
    language is unknown."""
    try:
        lexer = (DyadLexer if path.endswith(".dyad") else pygments.lexers.get_lexer_for_filename(path).__class__)(
            stripnl=False, ensurenl=False)
    except pygments.util.ClassNotFound:
        return ""
    if isinstance(lexer, pygments.lexers.TextLexer):
        return ""
    try:
        tokens = list(lexer.get_tokens(text))
    except Exception as error:  # a lexer bug costs this file its colours, not the build
        print(f"build.py: {path} is shown plain, as its lexer failed: {error!r}", file=sys.stderr)
        return ""
    lines, runs = [], []
    for token, value in tokens:
        letter = next((letter for kind, letter in SYNTAX if token in kind), ".")
        for i, part in enumerate(value.split("\n")):
            if i:
                lines.append("".join(f"{letter}{n}" for letter, n in runs))
                runs = []
            n = len(part.encode("utf-16-le")) // 2
            if n and runs and runs[-1][0] == letter:
                runs[-1][1] += n
            elif n:
                runs.append([letter, n])
    return "\n".join(lines + ["".join(f"{letter}{n}" for letter, n in runs)])


def merged_tree(repo, branches):
    """The tree a merge of `branches` would have, conflict markers included; merged two at a time."""
    merged = branches[0]
    for i, branch in enumerate(branches[1:], 1):
        base = git(repo, "merge-base", branch, *branches[:i]).strip()
        run = subprocess.run(["git", "-C", repo, "merge-tree", "--write-tree", f"--merge-base={base}", merged, branch], capture_output=True, text=True)
        tree = run.stdout.split("\n", 1)[0]
        # 1 means conflicts, with the tree still written; anything else, or no tree, is a failure
        if run.returncode not in (0, 1) or not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", tree):
            raise SystemExit(f"git merge-tree --write-tree failed for {branches} (needs git 2.42+): {run.stderr.strip()}")
        # merge-tree takes commits, not trees, so a third parent merges into a commit holding the first two's tree
        if i + 1 < len(branches):
            merged = git(repo, "-c", "user.name=AntiqueSteps", "-c", "user.email=antiquesteps@invalid", "commit-tree", "--no-gpg-sign", tree,
                         *[a for b in branches[:i + 1] for a in ("-p", b)], "-m", "AntiqueSteps merge").strip()
    return tree


def commits(repo, blobs, node_id, branch, bases):
    log = git(repo, "log", "--reverse", "--date=format:%Y-%m-%d %H:%M", "--format=%H%x1f%s%x1f%ad", branch, "--not", *bases)
    found = []
    for line in log.splitlines():
        sha, subject, date = line.split("\x1f")
        # first parent, so a merge commit shows what it brought into this branch
        text, files, olds, generated = diff(repo, blobs, f"node {node_id} commit {sha[:9]}", f"{sha}^1", sha)
        found.append({"sha": sha, "subject": subject, "date": date, "diff": text, "files": files, "olds": olds, "generated": generated})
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
    # a node that is its own ancestor has no column in the diagram
    done = set()
    def walk(node_id, path):
        if node_id in path:
            raise SystemExit(f"parents form a cycle: {' -> '.join(path[path.index(node_id):] + [node_id])}")
        if node_id not in done:
            for p in nodes[node_id].get("parents", []):
                walk(p, path + [node_id])
            done.add(node_id)
    for n in stack["nodes"]:
        walk(n["id"], [])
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
        old_side = merged_tree(repo, bases) if len(bases) > 1 else git(repo, "merge-base", bases[0], n["tip"]).strip()
        n["diff"], n["files"], n["olds"], n["generated"] = diff(repo, blobs, f"node {n['id']}", old_side, n["tip"])
        n["commits"] = commits(repo, blobs, n["id"], n["branch"], bases)
    data = {
        "title": stack.get("title", "Branch stack"),
        "intro": stack.get("intro", ""),
        "main": stack["main"],
        "nodes": stack["nodes"],
        "selected": selected or real,
        "notes": json.loads(Path(notes_path).read_text()) if notes_path else [],
        "blobs": blobs,
        "syntax": {},
    }
    if pygments is None:
        print("build.py: Pygments is not installed, so the page has no syntax highlighting (pip install pygments)", file=sys.stderr)
    else:
        built = [n for n in stack["nodes"] if not n["pending"]]
        for d in built + [c for n in built for c in n["commits"]]:
            for path, blob in [*d["files"].items(), *d["olds"].values()]:
                # by path, then blob: the path picks the lexer, so the same bytes under another extension differ
                if blob not in data["syntax"].setdefault(path, {}):
                    data["syntax"][path][blob] = highlight(path, blobs[blob] if blob in blobs else git(repo, "cat-file", "blob", blob))
    Path(out_path).write_text(assemble(data))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("stack")
    ap.add_argument("out")
    ap.add_argument("--notes")
    ap.add_argument("--nodes", help="comma-separated node ids selected at load; default all")
    a = ap.parse_args()
    build(a.stack, a.out, a.notes, a.nodes and a.nodes.split(","))
