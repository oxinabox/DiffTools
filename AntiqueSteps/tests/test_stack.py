import unittest

from stack import validate


def refused(nodes, selected=None, **top):
    with unittest.TestCase().assertRaises(SystemExit) as refusal:
        validate({"repo": "repo", "main": "main", "nodes": nodes, **top}, selected)
    return str(refusal.exception)


class Validate(unittest.TestCase):
    # Stacks build.py must refuse before it makes any git call.
    def test_a_good_stack_passes(self):
        validate({"repo": "repo", "main": "main", "nodes": [{"id": "A", "branch": "a"}, {"id": "B", "branch": "b", "parents": ["A"]}, {"id": "P"}]}, "B")

    def test_duplicate_id(self):
        self.assertIn("node ids must be unique", refused([{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}]))

    def test_id_that_is_not_ascii_letters_digits_hyphens(self):
        self.assertIn("node id 'a b': use only ASCII letters, digits and hyphens", refused([{"id": "a b", "branch": "x"}]))
        self.assertIn("is 101 characters long: use at most 100", refused([{"id": "a" * 101, "branch": "x"}]))
        validate({"repo": ".", "main": "main", "nodes": [{"id": "a" * 100, "branch": "x"}]})

    def test_repo_or_main_that_git_would_read_as_an_option(self):
        self.assertIn("repo and main must not start with '-'", refused([{"id": "A", "branch": "a"}], repo="-x"))
        self.assertIn("repo and main must not start with '-'", refused([{"id": "A", "branch": "a"}], main="-x"))

    def test_branch_that_git_would_read_as_an_option(self):
        self.assertIn("node A1: branch '-x' must not start with '-'", refused([{"id": "A1", "branch": "-x"}]))

    def test_branch_is_refused_before_a_node_that_names_it_as_parent_uses_it(self):
        # C comes first and names P as its parent, so P's branch must be refused before C uses it
        self.assertIn("node P: branch '-x' must not start with '-'",
                      refused([{"id": "C", "branch": "feeds-a2", "parents": ["P"]}, {"id": "P", "branch": "-x"}]))

    def test_unknown_parent(self):
        self.assertIn("node A has unknown parents {'Z'}", refused([{"id": "A", "branch": "a", "parents": ["Z"]}]))

    def test_node_with_a_branch_has_nothing_to_diff_against_when_its_parent_is_pending(self):
        self.assertIn("node R has a branch but its parents ['P'] are pending",
                      refused([{"id": "P"}, {"id": "R", "branch": "feeds-a1", "parents": ["P"]}]))

    def test_pending_or_unknown_node_cannot_be_the_selected_one(self):
        self.assertIn("--node has an unknown or pending id 'P'", refused([{"id": "P"}, {"id": "R", "branch": "feeds-a1"}], "P"))
        self.assertIn("--node has an unknown or pending id 'Q'", refused([{"id": "R", "branch": "feeds-a1"}], "Q"))

    def test_a_list_of_nodes_is_refused_and_the_message_names_node(self):
        # --nodes A1,B2 used to select several; only one node shows now
        message = refused([{"id": "A1", "branch": "a"}, {"id": "B2", "branch": "b"}], "A1,B2")
        self.assertIn("--node takes one node id, not a list ('A1,B2')", message)

    def test_cycle_through_another_node(self):
        self.assertIn("parents form a cycle: A -> B -> A", refused(
            [{"id": "A", "branch": "feeds-a1", "parents": ["B"]}, {"id": "B", "branch": "feeds-a2", "parents": ["A"]}]))

    def test_cycle_that_is_a_node_its_own_parent(self):
        self.assertIn("parents form a cycle: S -> S", refused([{"id": "C", "parents": ["S"]}, {"id": "S", "parents": ["S"]}]))

    def test_unknown_theme_is_refused_naming_the_valid_ids(self):
        message = refused([{"id": "A", "branch": "a"}], theme="nope")
        self.assertIn("theme 'nope'", message)
        self.assertIn("library", message)

    def test_a_known_theme_or_none_passes(self):
        stack = {"repo": "repo", "main": "main", "nodes": [{"id": "A", "branch": "a"}]}
        validate({**stack, "theme": "ocean"}, None, ["library", "ocean"])
        validate(stack, None, ["library", "ocean"])


if __name__ == "__main__":
    unittest.main()
