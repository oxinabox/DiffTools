"""Everything AntiqueSteps reads from git: diffs, blobs, generated-file attributes, merge trees, commits."""

import os
import re
import subprocess
import tempfile
from types import SimpleNamespace

import layout
import linguist
import pictures


def git(repo, *args):
    run = subprocess.run(["git", "-C", repo, *args], capture_output=True)
    if run.returncode:
        raise SystemExit(f"git {' '.join(args)} failed in {repo}: {run.stderr.decode('utf-8', 'replace').strip()}")
    # "replace": a file that is not UTF-8 (Latin-1, say) must not stop the build; its bad bytes show as U+FFFD.
    # Not text mode, which makes a lone CR a line break: only LF ends a line for git, so split on "\n", never with splitlines. A CRLF just loses its CR.
    return run.stdout.decode("utf-8", "replace").replace("\r\n", "\n")


def picture(repo, spec, folder, known):
    """The blob id of the file at `spec` (TIP:PATH, or a blob id), or None if there is none. `known`[blob] is then None if it is not a PNG, JPEG, GIF or WebP,
    {"why"} if it is one that the page has no room for, else {"src", "w", "h", "size"}, its address from `folder`: it is written to `folder`/img/, named by its blob id.
    The bytes decide, not the name: an SVG or HTML file beside the page could run scripts there, and a Git LFS pointer is no picture."""
    if "\0" in spec:  # no file has such a name, and no command takes it
        return None
    run = subprocess.run(["git", "-C", repo, "rev-parse", "--verify", "--quiet", spec], capture_output=True, text=True)
    blob = run.stdout.strip()
    if not blob or blob in known:
        return blob or None
    with subprocess.Popen(["git", "-C", repo, "cat-file", "blob", blob], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as run:
        data = run.stdout.read(pictures.LARGEST + 1)  # no more: a binary file may be gigabytes
    known[blob], found = None, pictures.header(data)
    if not found:
        return blob
    kind, width, height = found
    if why := pictures.refused(len(data), width, height, [p["size"] for p in known.values() if p and "size" in p]):
        known[blob] = {"why": why}
        return blob
    name = f"img/{blob}.{kind}"
    (folder / "img").mkdir(exist_ok=True)
    (folder / name).write_bytes(data)
    known[blob] = {"src": name, "w": width, "h": height, "size": len(data)}
    return blob


def parseable(diff, where):
    # shared/diff.js parse reads the path after the first " b/" of an unquoted header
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
    which are in neither and whose lines are cut when they are deleted, each section's box width in ch (layout.py), and what
    may be a picture: {number of the section: (path, old blob id or None, new blob id or None)}. By section, not path: a type
    change (symlink to file) is two sections for one path, a deleted one, then a new one. The new side's .gitattributes
    decide what is generated, or the old side's for a deleted file."""
    # no external diff or textconv drivers: they are commands from the repo's config, and would run at build
    text = parseable(git(repo, "diff", "--no-color", "--no-ext-diff", "--no-textconv", "--full-index", old_side, new_side), where)
    parts, sections = [part for part in re.split(r"(?m)^(?=diff --git )", text) if part.startswith("diff --git ")], []
    for part in parts:
        head, *lines = part.partition("\n@@")[0].split("\n")
        s = SimpleNamespace(path=head.split(" b/", 1)[1], old="0", new="0", source=None, deleted=False, binary=False)
        sections.append(s)
        for line in lines:
            if line.startswith("index "):
                s.old, s.new = line.split()[1].split("..")
            elif line.startswith(("rename from ", "copy from ")):
                s.source = line.split(" from ", 1)[1]  # the old side's path, whose lexer its rows need
            elif line.startswith("deleted file mode "):
                s.deleted = True  # from the header: a pure rename or mode change has no index line, so all-zero ids
            if line.startswith("Binary files ") or re.match(r"(index \S+|(new file|deleted file|old|new) mode) 160000$", line):
                s.binary = True  # no text lines; 160000: a submodule, whose ids are commits in another repo, not blobs
    last = {s.path: s for s in sections}  # of a type change the new file, which decides whether the path is generated
    deleted = {path for path, s in last.items() if s.deleted}
    attribute = {**generated_by_attribute(repo, new_side, [path for path in last if path not in deleted]),
                 **generated_by_attribute(repo, old_side, list(deleted))}
    files, olds, generated, pics = {}, {}, [], {}
    for path, s in last.items():
        # all zeros: no such side, so a deleted file's markers are read from its old side; both all zeros: no index line
        # (a pure rename or mode change), so they are read from the new side by path
        blob = s.new if s.new.strip("0") else s.old if s.old.strip("0") else f"{new_side}:{path}"
        content = "" if s.binary else git(repo, "cat-file", "blob", blob)
        if attribute[path] or attribute[path] is None and linguist.generated(path, content):
            generated.append(path)
        elif not s.binary and s.new.strip("0"):
            files[path] = s.new
            blobs.setdefault(s.new, content)
    for i, s in enumerate(sections):
        if s.path in generated:
            continue
        if s.binary:
            pics[i] = (s.path, *(blob if blob.strip("0") else None for blob in (s.old, s.new)))
        elif s.source and s.new == "0":  # renamed and not changed, so the diff has no ids and does not say if it is binary
            pics[i] = (s.path, *[git(repo, "rev-parse", f"{new_side}:{s.path}").strip()] * 2)
        elif s.old.strip("0"):
            olds[s.path] = [s.source or s.path, s.old]
    # a deleted generated file keeps only its header lines: the page shows its name, and none of its lines
    cut = deleted.intersection(generated)
    text = "".join(re.sub(r"(?ms)^(--- |Binary files ).*", "", part) if s.path in cut else part for part, s in zip(parts, sections))
    return text, files, olds, generated, layout.widths(text), pics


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
    log = git(repo, "log", "--reverse", "--date=format:%Y-%m-%d %H:%M", "--format=%H%x1f%ad%x1f%s", branch, "--not", *bases)
    found = []
    for line in filter(None, log.split("\n")):
        sha, date, subject = line.split("\x1f", 2)  # the subject last: it may hold any character
        # first parent, so a merge commit shows what it brought into this branch
        text, files, olds, generated, widths, pics = diff(repo, blobs, f"node {node_id} commit {sha[:9]}", f"{sha}^1", sha)
        found.append({"sha": sha, "subject": subject, "date": date, "diff": text, "files": files, "olds": olds, "generated": generated, "widths": widths, "pics": pics})
    return found
