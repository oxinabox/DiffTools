"""What a node shows after a branch it was made from has moved on: only what the node itself changed, or a message that says why there is more. Built from small repos made here (needs git)."""
import contextlib
import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build  # noqa: E402

ENV = {"GIT_AUTHOR_NAME": "Ada", "GIT_AUTHOR_EMAIL": "a@example.com", "GIT_COMMITTER_NAME": "Ada", "GIT_COMMITTER_EMAIL": "a@example.com",
       "GIT_AUTHOR_DATE": "2026-01-01T00:00:00Z", "GIT_COMMITTER_DATE": "2026-01-01T00:00:00Z", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "PATH": "/usr/bin:/bin"}


class Drift(unittest.TestCase):
    def setUp(self):
        self.env = dict(ENV)
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.home = Path(self.dir.name)
        (self.home / "r").mkdir()
        self.git("init", "-q", "-b", "main")
        self.commit("base.txt", "base")
        for name in "a", "b":  # two branches off main, a file each
            self.git("checkout", "-q", "-b", name, "main")
            self.commit(f"{name}.txt", "one")

    def git(self, *args):
        subprocess.run(["git", "-C", self.home / "r", *args], check=True, env=self.env, capture_output=True)

    def commit(self, path, text, *flags):
        (self.home / "r" / path).write_text(text + "\n")
        self.git("add", path)
        self.git("commit", "-q", "-m", f"{path}: {text}", *flags)

    def node(self, *parents):
        """The files and the commit subjects the page has for a node on branch `n` with these parents."""
        nodes = [{"id": p, "title": p, "branch": p, "parents": []} for p in parents] + [{"id": "n", "title": "n", "branch": "n", "parents": list(parents)}]
        (self.home / "stack.json").write_text(json.dumps({"title": "t", "repo": "r", "main": "main", "nodes": nodes}))
        with contextlib.redirect_stderr(io.StringIO()) as err:
            build.build(self.home / "stack.json", self.home / "page.html")
        self.said = [line for line in err.getvalue().splitlines() if " too, with another id" in line]
        data = json.loads(re.search(r'<script[^>]*id="data"[^>]*>(.*?)</script>', (self.home / "page.html").read_text(), re.S)[1])
        n = next(n for n in data["nodes"] if n["id"] == "n")
        self.also = n["also"]
        self.diff = n["diff"]
        return sorted(re.findall(r"^diff --git a/.* b/(.*)$", n["diff"], re.M)), [c["subject"] for c in n["commits"]]

    def on_a_and_b(self):
        self.git("checkout", "-q", "-b", "n", "a")
        self.git("merge", "-q", "--no-edit", "b")
        self.commit("n.txt", "mine")

    def test_two_parents_that_did_not_move(self):
        self.on_a_and_b()
        self.assertEqual(self.node("a", "b")[0], ["n.txt"])

    def test_one_parent_that_moved_on(self):
        self.git("checkout", "-q", "-b", "n", "a")
        self.commit("n.txt", "mine")
        self.git("checkout", "-q", "a")
        self.commit("later.txt", "after n was made")
        self.assertEqual(self.node("a"), (["n.txt"], ["n.txt: mine"]))

    def test_one_of_two_parents_that_moved_on(self):
        self.on_a_and_b()
        self.git("checkout", "-q", "a")
        self.commit("later.txt", "after n was made")
        self.assertEqual(self.node("a", "b")[0], ["n.txt"], "a's later file is not something n removed")
        self.assertEqual((self.also, self.said), ([], []))

    def test_a_newer_state_of_a_parent_was_merged_later(self):
        self.on_a_and_b()
        self.git("checkout", "-q", "a")
        self.commit("later.txt", "merged into n later")
        self.git("checkout", "-q", "n")
        self.git("merge", "-q", "--no-edit", "a")
        self.git("checkout", "-q", "a")
        self.commit("latest.txt", "not in n")
        self.assertEqual(self.node("a", "b")[0], ["n.txt"])

    def test_parents_that_were_merged_with_each_other_later(self):
        for newer in "a", "b":  # git names the newer one first when there are two best merge bases
            with self.subTest(newer=newer):
                self.doCleanups()
                self.setUp()
                self.env["GIT_COMMITTER_DATE"] = "2026-01-02T00:00:00Z"
                self.git("checkout", "-q", newer)
                self.commit(f"{newer}.txt", "two")
                self.on_a_and_b()
                self.git("checkout", "-q", "a")
                self.git("merge", "-q", "--no-edit", "b")
                self.commit("later.txt", "not in n")
                self.assertEqual(self.node("a", "b")[0], ["n.txt"], "a.txt is a's, and b.txt is b's")

    def test_one_parent_and_the_node_merged_the_same_branch(self):
        self.on_a_and_b()
        self.git("checkout", "-q", "a")
        self.git("merge", "-q", "--no-edit", "b")
        self.assertEqual(self.node("a")[0], ["n.txt"])

    def test_parents_that_conflict_where_the_node_left_them(self):
        for name in "a", "b":
            self.git("checkout", "-q", name)
            self.commit("base.txt", name)
        self.git("checkout", "-q", "-b", "n", "a")
        self.git("merge", "-q", "-s", "ours", "--no-edit", "b")
        self.commit("b.txt", "one")
        self.node("a", "b")
        self.assertRegex(self.diff, r"(?m)^-<<<<<<< a$")
        self.assertRegex(self.diff, r"(?m)^->>>>>>> b$")
        self.git("checkout", "-q", "a")
        self.commit("base.txt", "a, later")
        self.assertEqual(self.node("a", "b")[0], ["base.txt"], "how n solved the conflict, and nothing of a's later wording")
        self.assertNotIn("a, later", self.diff)
        self.assertRegex(self.diff, r"(?m)^-<<<<<<< [0-9a-f]{40}$", "a's name would say that this is its wording now")
        self.assertRegex(self.diff, r"(?m)^->>>>>>> b$")

    def test_a_parent_that_was_rewritten(self):
        self.git("checkout", "-q", "-b", "n", "a")
        self.commit("n.txt", "mine")
        self.git("checkout", "-q", "main")
        self.commit("base.txt", "main moved")
        self.git("rebase", "-q", "main", "a")
        self.assertEqual(self.node("a"), (["a.txt", "n.txt"], ["a.txt: one", "n.txt: mine"]), "nothing is left out on a guess")
        self.assertEqual(self.also, [["a", 1]])
        self.assertEqual(len(self.said), 1)
        self.assertRegex(self.said[0], r"node n: 1 of its 2 commits seems to be in a too, .*rebase n on it and check the result; or give that parent's node")

    def test_a_commit_that_main_has_too(self):
        self.git("checkout", "-q", "-b", "n", "main")
        for name in "one", "two", "three":
            self.commit(f"{name}.txt", name)
        self.git("checkout", "-q", "main")
        self.commit("base.txt", "main moved")
        self.git("cherry-pick", "n~1", "n~2")
        self.assertEqual(len(self.node()[1]), 3)
        self.assertEqual(self.also, [["main", 2]])
        self.assertRegex(self.said[0], r"2 of its 3 commits seem to be in main too, .*rebase n on it and check the result\.$")

    def test_empty_commits_are_no_copies_of_each_other(self):
        self.git("checkout", "-q", "-b", "n", "main")
        self.git("commit", "-q", "--allow-empty", "-m", "n's note")
        self.git("checkout", "-q", "main")
        self.git("commit", "-q", "--allow-empty", "-m", "main's note")
        self.node()
        self.assertEqual((self.also, self.said), ([], []))

    def test_two_parents_only_count_the_commits_that_are_shown(self):
        self.on_a_and_b()
        self.git("checkout", "-q", "a")
        self.commit("later.txt", "so that the copy gets an id of its own")
        self.git("cherry-pick", "b")
        self.node("a", "b")
        self.assertEqual(self.also, [], "b's commit has a copy in a, but it is b's, and not among n's")


if __name__ == "__main__":
    unittest.main()
