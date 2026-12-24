import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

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


class Prs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.tmp = Path(tmp.name)
        cls.git("init", "-q", "-b", "main", "origin", repo=".")
        cls.commit("origin", "base")
        for branch, start in (("a", "main"), ("b", "a"), ("c", "main"), ("closed", "main"), ("d", "closed"), ("merged", "main"), ("e", "merged"), ("release/1", "main"),
                              ("f", "release/1"), ("release-1", "main"), ("g", "release-1"), ("fork", "main")):
            cls.git("checkout", "-q", "-b", branch, start)
            cls.commit("origin", branch)
        cls.git("checkout", "-q", "main")
        cls.git("merge", "-q", "--no-ff", "-m", "Merge 6", "merged")
        cls.git("update-ref", "refs/pull/9/head", "fork")
        cls.git("branch", "-q", "-D", "fork")
        cls.git("clone", "-q", "origin", "clone", repo=".")
        # moved after the clone, so the script has to fetch
        cls.git("checkout", "-q", "c")
        cls.commit("origin", "c, second")
        cls.git("checkout", "-q", "b", repo="clone")
        cls.commit("clone", "not pushed")

    @classmethod
    def git(cls, *args, repo="origin"):
        return subprocess.run(["git", "-C", str(cls.tmp / repo), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True, text=True).stdout.strip()

    @classmethod
    def commit(cls, repo, name):
        (cls.tmp / repo / (name.replace("/", "-") + ".txt")).write_text(name + "\n")
        cls.git("add", "-A", repo=repo)
        cls.git("commit", "-q", "-m", name, repo=repo)

    def run_script(self, prs, out="stack.json", ok=True, tips=True):
        if tips:  # as gh gives them: the tip each PR has on GitHub
            prs = [{**p, "headRefOid": self.git("rev-parse", f"refs/pull/{p['number']}/head" if p["isCrossRepository"] else p["headRefName"])} for p in prs]
        (self.tmp / "prs.json").write_text(json.dumps(prs))
        run = subprocess.run([sys.executable, "-B", str(HERE / "github" / "prs.py"), str(self.tmp / out), "--repo", str(self.tmp / "clone"), "--prs", str(self.tmp / "prs.json")],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode == 0, ok, run.stderr)
        return json.loads((self.tmp / out).read_text()) if ok else None, run.stderr

    def test_one_node_per_open_pr_with_its_parents_and_only_its_own_commits(self):
        stack, err = self.run_script(PRS)
        nodes = {n["id"]: n for n in stack["nodes"]}
        self.assertEqual({i: (n["branch"], n["parents"]) for i, n in nodes.items()}, {
            "PR1": ("origin/a", []), "PR2": ("origin/b", ["PR1"]), "PR3": ("origin/c", []), "PR4": ("origin/closed", []), "PR5": ("origin/d", ["PR4"]),
            "PR7": ("origin/e", []), BASE: ("origin/release/1", []), "PR8": ("origin/f", [BASE]), "PR9": ("origin/pull/9/head", [])})
        order = list(nodes)
        self.assertTrue(all(order.index(p) < order.index(i) for i, n in nodes.items() for p in n["parents"]), order)
        self.assertEqual((stack["main"], stack["title"]), ("origin/main", "ada/reactor: open pull requests"))
        self.assertIn("closed", nodes["PR4"]["state"])
        self.assertIn("no pull request", nodes[BASE]["state"])
        self.assertIn(f"{URL}/pull/3", nodes["PR3"]["description"])
        self.assertIn("draft", nodes["PR3"]["description"])
        self.assertTrue(nodes["PR1"]["description"].endswith("Body 1"))
        self.assertIn(f"{URL}/blob/a/", nodes["PR1"]["pictures"])
        self.assertNotIn("pictures", nodes["PR9"], "a fork's pictures are not at this repo's addresses")
        self.assertIn("PR2: your local b has 1 commit that origin/b lacks", err)

        subprocess.run([sys.executable, "-B", str(HERE / "build.py"), str(self.tmp / "stack.json"), str(self.tmp / "out.html")], check=True, capture_output=True)
        subjects = {n["id"]: [c["subject"] for c in n["commits"]] for n in data_of(self.tmp / "out.html")["nodes"]}
        self.assertEqual(subjects, {"PR1": ["a"], "PR2": ["b"], "PR3": ["c", "c, second"], "PR4": ["closed"], "PR5": ["d"], "PR7": ["e"], BASE: ["release/1"],
                                    "PR8": ["f"], "PR9": ["fork"]})

    def test_a_second_run_keeps_the_words_the_agent_wrote(self):
        stack, _ = self.run_script(PRS, "again.json")
        stack.update(title="My board", intro="Hello", theme="ocean")
        stack["nodes"][0].update(title="Short", state="ready", summary="What to look at", branch="origin/old", parents=["X"], description="old")
        (self.tmp / "again.json").write_text(json.dumps(stack))
        again, _ = self.run_script(PRS[1:], "again.json")
        self.assertEqual([again[k] for k in ("title", "intro", "theme")], ["My board", "Hello", "ocean"])
        first = again["nodes"][0]
        self.assertEqual([first[k] for k in ("title", "state", "summary", "branch", "parents")], ["Short", "ready", "What to look at", "origin/a", []])
        self.assertIn("Body 1", first["description"])
        self.assertNotIn("PR9", [n["id"] for n in again["nodes"]])
        closed, _ = self.run_script([{**p, "state": "CLOSED"} if p["number"] == 1 else p for p in PRS], "again.json")
        self.assertEqual(closed["nodes"][0]["state"], "closed, here only as the base of an open PR", "an old state does not hide that the PR closed")
        reopened, _ = self.run_script(PRS, "again.json")
        self.assertNotIn("state", {n["id"]: n for n in reopened["nodes"]}["PR1"], "nor does the script's own word outlive the reason for it")

    def test_two_bases_whose_names_differ_only_in_punctuation_are_two_nodes(self):
        stack, _ = self.run_script([pr(8, "f", "release/1"), pr(10, "g", "release-1")], "two.json")
        self.assertEqual({n["id"]: (n["branch"], n["parents"]) for n in stack["nodes"]}, {
            BASE: ("origin/release/1", []), "PR8": ("origin/f", [BASE]), "base-release-1": ("origin/release-1", []), "PR10": ("origin/g", ["base-release-1"])})

    def test_open_prs_that_go_both_ways_are_cut_with_a_warning(self):
        stack, err = self.run_script([pr(1, "a", "b"), pr(2, "b", "a"), pr(3, "c", "main")], "cycle.json")
        self.assertEqual({n["id"]: n["parents"] for n in stack["nodes"]}, {"PR2": [], "PR1": ["PR2"], "PR3": []})
        self.assertIn("PR2", err)
        self.assertIn("circle", err)

    def test_a_tip_that_is_not_the_one_on_github_stops_it(self):
        _, err = self.run_script([pr(1, "a", "main")], "other.json", ok=False, tips=False)
        self.assertIn(self.git("rev-parse", "a"), err)
        self.assertIn(f"{1:040}", err)
        self.assertFalse((self.tmp / "other.json").exists())

    def test_no_open_pr_writes_nothing(self):
        _, err = self.run_script([p for p in PRS if p["state"] != "OPEN"], "none.json", ok=False)
        self.assertIn("no open pull requests", err)
        self.assertFalse((self.tmp / "none.json").exists())


if __name__ == "__main__":
    unittest.main()
