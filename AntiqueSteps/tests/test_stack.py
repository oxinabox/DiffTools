import pytest

from stack import validate


def refused(nodes, selected=None, **top):
    with pytest.raises(SystemExit) as refusal:
        validate({"repo": "repo", "main": "main", "nodes": nodes, **top}, selected)
    return str(refusal.value)


# Stacks build.py must refuse before it makes any git call.
def test_a_good_stack_passes():
    validate({"repo": "repo", "main": "main", "nodes": [{"id": "A", "branch": "a"}, {"id": "B", "branch": "b", "parents": ["A"]}, {"id": "P"}]}, "B")


def test_duplicate_id():
    assert "node ids must be unique" in refused([{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}])


def test_id_that_is_not_ascii_letters_digits_hyphens():
    assert "node id 'a b': use only ASCII letters, digits and hyphens" in refused([{"id": "a b", "branch": "x"}])


def test_repo_or_main_that_git_would_read_as_an_option():
    assert "repo and main must not start with '-'" in refused([{"id": "A", "branch": "a"}], repo="-x")
    assert "repo and main must not start with '-'" in refused([{"id": "A", "branch": "a"}], main="-x")


def test_branch_that_git_would_read_as_an_option():
    assert "node A1: branch '-x' must not start with '-'" in refused([{"id": "A1", "branch": "-x"}])


def test_branch_is_refused_before_a_node_that_names_it_as_parent_uses_it():
    # C comes first and names P as its parent, so P's branch must be refused before C uses it
    assert "node P: branch '-x' must not start with '-'" in refused(
        [{"id": "C", "branch": "feeds-a2", "parents": ["P"]}, {"id": "P", "branch": "-x"}])


def test_unknown_parent():
    assert "node A has unknown parents {'Z'}" in refused([{"id": "A", "branch": "a", "parents": ["Z"]}])


def test_node_with_a_branch_has_nothing_to_diff_against_when_its_parent_is_pending():
    assert "node R has a branch but its parents ['P'] are pending" in refused(
        [{"id": "P"}, {"id": "R", "branch": "feeds-a1", "parents": ["P"]}])


def test_pending_or_unknown_node_cannot_be_the_selected_one():
    assert "--node has an unknown or pending id 'P'" in refused([{"id": "P"}, {"id": "R", "branch": "feeds-a1"}], "P")
    assert "--node has an unknown or pending id 'Q'" in refused([{"id": "R", "branch": "feeds-a1"}], "Q")


def test_a_list_of_nodes_is_refused_and_the_message_names_node():
    # --nodes A1,B2 used to select several; only one node shows now
    message = refused([{"id": "A1", "branch": "a"}, {"id": "B2", "branch": "b"}], "A1,B2")
    assert "--node takes one node id, not a list ('A1,B2')" in message


def test_cycle_through_another_node():
    assert "parents form a cycle: A -> B -> A" in refused(
        [{"id": "A", "branch": "feeds-a1", "parents": ["B"]}, {"id": "B", "branch": "feeds-a2", "parents": ["A"]}])


def test_cycle_that_is_a_node_its_own_parent():
    assert "parents form a cycle: S -> S" in refused([{"id": "C", "parents": ["S"]}, {"id": "S", "parents": ["S"]}])


def test_unknown_theme_is_refused_naming_the_valid_ids():
    message = refused([{"id": "A", "branch": "a"}], theme="nope")
    assert "theme 'nope'" in message
    assert "library" in message


def test_a_known_theme_or_none_passes():
    stack = {"repo": "repo", "main": "main", "nodes": [{"id": "A", "branch": "a"}]}
    validate({**stack, "theme": "ocean"}, None, ["library", "ocean"])
    validate(stack, None, ["library", "ocean"])
