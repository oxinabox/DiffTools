#!/usr/bin/env python3
"""A repo's open pull requests into a stack.json: `prs.py stack.json [--repo PATH] [--main main] [--prs FILE]`.
One node per open PR, its parent from the PR's base branch, its tip from origin (fetched first), its text as the description.
If stack.json exists, the words in it are kept: the page's title, intro and theme, and each node's title, state and summary.
It only reads from GitHub. --prs reads the PRs from a file (JSON from `gh pr list --state all --json FIELDS`) instead of asking gh."""

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from gitread import git

FIELDS = "number,title,body,url,state,isDraft,headRefName,baseRefName,headRefOid,isCrossRepository"
BASE_ONLY = ", here only as the base of an open PR"


def ask(repo):
    # shortcut: at most 1000 open PRs and the newest 300 closed ones, which only name a base with no open PR; page through them if a repo has more
    prs = []
    for state, limit in (("open", 1000), ("closed", 300)):
        run = subprocess.run(["gh", "pr", "list", "--state", state, "--limit", str(limit), "--json", FIELDS], cwd=repo, capture_output=True, text=True)
        if run.returncode:
            raise SystemExit(f"gh pr list failed: {run.stderr.strip()}")
        prs += json.loads(run.stdout)
    return prs


def tip(repo, ref):
    """The commit at `ref`, or "" if there is none."""
    return subprocess.run(["git", "-C", repo, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"], capture_output=True, text=True).stdout.strip()


def branch_of(p):
    return f"pull/{p['number']}/head" if p["isCrossRepository"] else p["headRefName"]


def nodes_of(prs, repo, main):
    # Open wins over closed, then the newest. A base is always a branch of this repo, so a fork's branch with the same name is not it.
    heads = {p["headRefName"]: p for p in sorted(prs, key=lambda p: (p["state"] == "OPEN", p["number"])) if not p["isCrossRepository"]}
    nodes, seen = [], set()

    def add(p):
        node_id, fork = f"PR{p['number']}", p["isCrossRepository"]
        if node_id not in seen:
            seen.add(node_id)
            branch, home = branch_of(p), p["url"].rsplit("/pull/", 1)[0]
            raw = home.replace("https://github.com/", "https://raw.githubusercontent.com/")
            node = {"id": node_id, "title": p["title"], "branch": f"origin/{branch}", "parents": parents(p["baseRefName"]),
                    "description": f"[#{p['number']} on GitHub]({p['url']}){' (draft)' if p['isDraft'] else ''}\n\n{p['body']}"}
            if not fork:  # where the PR's text finds a picture that is in its own branch
                node["pictures"] = [f"{at}/{ref}/" for ref in (branch, p["headRefOid"]) for at in (f"{home}/blob", f"{home}/raw", raw, f"{raw}/refs/heads")]
            if p["state"] != "OPEN":
                node["state"] = p["state"].lower() + BASE_ONLY
            nodes.append(node)
        elif not any(n["id"] == node_id for n in nodes):  # its own parents are still being looked for
            print(f"prs.py: the open PRs' bases go round in a circle at {node_id}: the one built on it is shown against origin/{main}", file=sys.stderr)
            return []
        return [node_id]

    def parents(base):
        p, ref = heads.get(base), f"origin/{base}"
        if base == main:
            return []
        if p and p["state"] == "OPEN":
            return add(p)
        if not tip(repo, ref):
            print(f"prs.py: {ref} is gone, so what was built on it is shown against origin/{main}", file=sys.stderr)
            return []
        if subprocess.run(["git", "-C", repo, "merge-base", "--is-ancestor", ref, f"origin/{main}"]).returncode == 0:
            return []  # merged: main has its commits
        # Closed, squashed, or never a PR: its commits are not in main. As a node of its own, they stay out of the PR above it.
        if p:
            return add(p)
        plain = re.sub(r"[^A-Za-z0-9]+", "-", base)
        # release/1 and release-1 are two branches
        node_id = "base-" + (plain if plain == base else f"{plain}-{hashlib.sha1(base.encode()).hexdigest()[:8]}")
        if node_id not in seen:
            seen.add(node_id)
            nodes.append({"id": node_id, "title": base, "branch": ref, "parents": [], "state": "no pull request" + BASE_ONLY})
        return [node_id]

    for p in sorted(prs, key=lambda p: p["number"]):
        if p["state"] == "OPEN":
            add(p)
    return nodes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("--repo", default=".")
    ap.add_argument("--main", default="main", help="the branch that the stacks are merged into")
    ap.add_argument("--prs", type=Path)
    a = ap.parse_args()
    repo = str(Path(a.repo).resolve())
    prs = json.loads(a.prs.read_text()) if a.prs else ask(repo)
    first = next((p for p in prs if p["state"] == "OPEN"), None)
    if not first:
        raise SystemExit("no open pull requests")
    git(repo, "fetch", "--quiet", "origin")
    forks = [p["number"] for p in prs if p["state"] == "OPEN" and p["isCrossRepository"]]
    if forks:
        git(repo, "fetch", "--quiet", "origin", *[f"+refs/pull/{n}/head:refs/remotes/origin/pull/{n}/head" for n in forks])

    # a clone of a fork has another origin than the repo gh reads: its branches of the same names are not these PRs
    for p in prs:
        if p["state"] == "OPEN" and (here := tip(repo, f"refs/remotes/origin/{branch_of(p)}")) != p["headRefOid"]:
            raise SystemExit(f"PR{p['number']}: origin/{branch_of(p)} is {here or 'missing'}, but the PR's tip on GitHub is {p['headRefOid']}. Is origin the repo of the PRs? If someone has just pushed, run this again.")

    old = json.loads(a.out.read_text()) if a.out.exists() else {"nodes": []}
    words = {n["id"]: {k: n[k] for k in ("title", "state", "summary") if k in n and not str(n[k]).endswith(BASE_ONLY)} for n in old["nodes"]}
    stack = {"title": f"{'/'.join(first['url'].split('/')[3:5])}: open pull requests", "intro": "", **{k: old[k] for k in ("title", "intro", "theme") if k in old},
             "repo": repo, "main": f"origin/{a.main}", "nodes": [{**n, **words.get(n["id"], {}), **{k: n[k] for k in ("state",) if k in n}} for n in nodes_of(prs, repo, a.main)]}
    a.out.write_text(json.dumps(stack, indent=1, ensure_ascii=False) + "\n")

    for n in stack["nodes"]:
        print(f"{n['id']}: {n['branch']} on {', '.join(n['parents']) or stack['main']}{'' if n['id'] in words else ' (new)'}")
        local = n["branch"].removeprefix("origin/")
        if tip(repo, f"refs/heads/{local}") and (ahead := int(git(repo, "rev-list", "--count", f"{n['branch']}..refs/heads/{local}"))):
            print(f"prs.py: {n['id']}: your local {local} has {ahead} commit{'s' * (ahead > 1)} that {n['branch']} lacks: the page shows what is pushed", file=sys.stderr)
    if gone := [i for i in words if i not in {n["id"] for n in stack["nodes"]}]:
        print(f"no longer here: {', '.join(gone)}")


if __name__ == "__main__":
    main()
