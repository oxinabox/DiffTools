import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

from tests.page_data import data_of

HERE = Path(__file__).parent.parent
URL = "https://github.com/ada/reactor"
BASE = "base-release-1-" + hashlib.sha1(b"release/1").hexdigest()[:8]


def pr(number, head, base, state="OPEN", fork=False, **more):
    return {"number": number, "title": f"Title {number}", "body": f"Body {number}", "url": f"{URL}/pull/{number}", "state": state, "isDraft": False,
            "headRefName": head, "baseRefName": base, "headRefOid": f"{number:040}", "isCrossRepository": fork, **more}


# Two chains on main (1 <- 2 and 3), a base whose PR is closed (4 <- 5), one whose PR is merged (6 <- 7), a base that never had
# a PR (8), and a fork's PR (9) whose branch has the name of PR 1's.
PRS = [pr(9, "a", "main", fork=True), pr(8, "f", "release/1"), pr(7, "e", "merged"), pr(6, "merged", "main", "MERGED"), pr(5, "d", "closed"),
       pr(4, "closed", "main", "CLOSED"), pr(3, "c", "main", isDraft=True), pr(1, "a", "main"), pr(2, "b", "a")]


class Repos:
    """An origin with the branches of PRS, and a clone of it, in `tmp`."""

    def __init__(self, tmp):
        self.tmp = tmp
        self.git("init", "-q", "-b", "main", "origin", repo=".")
        self.commit("origin", "base")
        for branch, start in (("a", "main"), ("b", "a"), ("c", "main"), ("closed", "main"), ("d", "closed"), ("merged", "main"), ("e", "merged"), ("release/1", "main"),
                              ("f", "release/1"), ("release-1", "main"), ("g", "release-1"), ("fork", "main")):
            self.git("checkout", "-q", "-b", branch, start)
            self.commit("origin", branch)
        self.git("checkout", "-q", "main")
        self.git("merge", "-q", "--no-ff", "-m", "Merge 6", "merged")
        self.git("update-ref", "refs/pull/9/head", "fork")
        self.git("branch", "-q", "-D", "fork")
        self.git("clone", "-q", "origin", "clone", repo=".")
        # moved after the clone, so the script has to fetch
        self.git("checkout", "-q", "c")
        self.commit("origin", "c, second")
        self.git("checkout", "-q", "b", repo="clone")
        self.commit("clone", "not pushed")

    def git(self, *args, repo="origin"):
        return subprocess.run(["git", "-C", str(self.tmp / repo), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, repo, name):
        (self.tmp / repo / (name.replace("/", "-") + ".txt")).write_text(name + "\n")
        self.git("add", "-A", repo=repo)
        self.git("commit", "-q", "-m", name, repo=repo)

    def run(self, prs, out="stack.json", ok=True, tips=True):
        """prs.py on `prs`: the stack it wrote (None if it must fail, with ok=False), and its stderr."""
        if tips:  # as gh gives them: the tip each PR has on GitHub
            prs = [{**p, "headRefOid": self.git("rev-parse", f"refs/pull/{p['number']}/head" if p["isCrossRepository"] else p["headRefName"])} for p in prs]
        (self.tmp / "prs.json").write_text(json.dumps(prs))
        run = subprocess.run([sys.executable, "-B", str(HERE / "github" / "prs.py"), str(self.tmp / out), "--repo", str(self.tmp / "clone"), "--prs", str(self.tmp / "prs.json")],
                             capture_output=True, text=True)
        assert (run.returncode == 0) == ok, run.stderr
        return json.loads((self.tmp / out).read_text()) if ok else None, run.stderr


@pytest.fixture(scope="module")
def repos(tmp_path_factory):
    return Repos(tmp_path_factory.mktemp("prs"))


def test_one_node_per_open_pr_with_its_parents_and_only_its_own_commits(repos):
    stack, err = repos.run(PRS)
    nodes = {n["id"]: n for n in stack["nodes"]}
    assert {i: (n["branch"], n["parents"]) for i, n in nodes.items()} == {
        "PR1": ("origin/a", []), "PR2": ("origin/b", ["PR1"]), "PR3": ("origin/c", []), "PR4": ("origin/closed", []), "PR5": ("origin/d", ["PR4"]),
        "PR7": ("origin/e", []), BASE: ("origin/release/1", []), "PR8": ("origin/f", [BASE]), "PR9": ("origin/pull/9/head", [])}
    order = list(nodes)
    assert all(order.index(p) < order.index(i) for i, n in nodes.items() for p in n["parents"]), order
    assert (stack["main"], stack["title"]) == ("origin/main", "ada/reactor: open pull requests")
    assert "closed" in nodes["PR4"]["state"]
    assert "no pull request" in nodes[BASE]["state"]
    assert f"{URL}/pull/3" in nodes["PR3"]["description"]
    assert "draft" in nodes["PR3"]["description"]
    assert nodes["PR1"]["description"].endswith("Body 1")
    assert f"{URL}/blob/a/" in nodes["PR1"]["pictures"]
    assert "pictures" not in nodes["PR9"], "a fork's pictures are not at this repo's addresses"
    assert "PR2: your local b has 1 commit that origin/b lacks" in err

    subprocess.run([sys.executable, "-B", str(HERE / "build.py"), str(repos.tmp / "stack.json"), str(repos.tmp / "out.html")], check=True, capture_output=True)
    subjects = {n["id"]: [c["subject"] for c in n["commits"]] for n in data_of(repos.tmp / "out.html")["nodes"]}
    assert subjects == {"PR1": ["a"], "PR2": ["b"], "PR3": ["c", "c, second"], "PR4": ["closed"], "PR5": ["d"], "PR7": ["e"], BASE: ["release/1"], "PR8": ["f"], "PR9": ["fork"]}


def test_a_second_run_keeps_the_words_the_agent_wrote(repos):
    stack, _ = repos.run(PRS, "again.json")
    stack.update(title="My board", intro="Hello", theme="ocean")
    stack["nodes"][0].update(title="Short", state="ready", summary="What to look at", branch="origin/old", parents=["X"], description="old")
    (repos.tmp / "again.json").write_text(json.dumps(stack))
    again, _ = repos.run(PRS[1:], "again.json")
    assert [again[k] for k in ("title", "intro", "theme")] == ["My board", "Hello", "ocean"]
    first = again["nodes"][0]
    assert [first[k] for k in ("title", "state", "summary", "branch", "parents")] == ["Short", "ready", "What to look at", "origin/a", []]
    assert "Body 1" in first["description"]
    assert "PR9" not in [n["id"] for n in again["nodes"]]
    closed, _ = repos.run([{**p, "state": "CLOSED"} if p["number"] == 1 else p for p in PRS], "again.json")
    assert closed["nodes"][0]["state"] == "closed, here only as the base of an open PR", "an old state does not hide that the PR closed"
    reopened, _ = repos.run(PRS, "again.json")
    assert "state" not in {n["id"]: n for n in reopened["nodes"]}["PR1"], "nor does the script's own word outlive the reason for it"


def test_two_bases_whose_names_differ_only_in_punctuation_are_two_nodes(repos):
    stack, _ = repos.run([pr(8, "f", "release/1"), pr(10, "g", "release-1")], "two.json")
    assert {n["id"]: (n["branch"], n["parents"]) for n in stack["nodes"]} == {
        BASE: ("origin/release/1", []), "PR8": ("origin/f", [BASE]), "base-release-1": ("origin/release-1", []), "PR10": ("origin/g", ["base-release-1"])}


def test_open_prs_that_go_both_ways_are_cut_with_a_warning(repos):
    stack, err = repos.run([pr(1, "a", "b"), pr(2, "b", "a"), pr(3, "c", "main")], "cycle.json")
    assert {n["id"]: n["parents"] for n in stack["nodes"]} == {"PR2": [], "PR1": ["PR2"], "PR3": []}
    assert "PR2" in err
    assert "circle" in err


def test_a_tip_that_is_not_the_one_on_github_stops_it(repos):
    _, err = repos.run([pr(1, "a", "main")], "other.json", ok=False, tips=False)
    assert repos.git("rev-parse", "a") in err
    assert f"{1:040}" in err
    assert not (repos.tmp / "other.json").exists()


def test_no_open_pr_writes_nothing(repos):
    _, err = repos.run([p for p in PRS if p["state"] != "OPEN"], "none.json", ok=False)
    assert "no open pull requests" in err
    assert not (repos.tmp / "none.json").exists()
