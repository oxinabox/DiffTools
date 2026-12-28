"""Only LF ends a line, as for git: the build keeps the rest of a line after a lone CR or any other break."""
import re
import subprocess

import pytest

import gitread
import syntax

BREAKS = "\r \u2028 \u2029 \x0b \x0c \x1c \x85".split(" ")
FILES = {  # name: (before, after)
    "cr.txt": (b"one\ngone\rGONE\nkeep\rKEEP\nlast\n", b"one\nadded\rADDED\nkeep\rKEEP\nlast\n"),
    "heads.txt": (b"", "".join(f"a{b}diff --git a/x b/x{b}index 1..2{b}@@ -1 +1 @@{b}Binary files a and b differ\n" for b in BREAKS).encode()),
    "plain.txt": (b"one\n", b"one\nglow\rdiff --git a/fake.txt b/fake.txt\nlast\n"),
    "forged.txt": (b"one\n", b"one\nglow\rdiff --git a/real.png b/real.png\rindex " + b"0" * 40 + b".." + b"1" * 40 + b"\rBinary files /dev/null and b/real.png differ\nhidden\n"),
    ".gitattributes": (b"", b"# note\rcr.txt linguist-generated\nmac.txt -linguist-generated\r\n"),
    "mac.txt": (b"one\rtwo\r", b"one\rthree\r"),
    "crlf.txt": (b"one\r\ntwo\r\n", b"one\r\nthree\r\n"),
    "both.txt": (b"", b"one\r\r\ntwo\rTWO\r\n"),
    "latin1.txt": (b"caf\xe9\rCAF\xc9\n", b"th\xe9\rTH\xc9\n")}


@pytest.fixture(scope="module")
def repo(tmp_path_factory):
    path = tmp_path_factory.mktemp("lines")

    def git(*args):
        return subprocess.run(["git", "-C", str(path), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", "-c", "core.autocrlf=false", *args], check=True, capture_output=True).stdout
    git("init", "-q", "-b", "main")
    for side, message in enumerate(["before", "after \r \u2028 a\x0cb \x1c c \x1f d"]):
        for name, both in FILES.items():
            (path / name).write_bytes(both[side])
        git("add", "-A")
        git("commit", "-q", "--cleanup=verbatim", "-m", message)
    return path, git, *git("rev-list", "--reverse", "HEAD").decode().split()


def as_shown(raw):
    """What git wrote, a CRLF as LF."""
    return raw.decode("utf-8", "replace").replace("\r\n", "\n")


def test_the_diff_and_the_files_are_git_s_line_for_line(repo):
    path, git, old, new = repo
    blobs = {}
    text, files, olds, generated, widths, pics = gitread.diff(str(path), blobs, "here", old, new)
    assert text == as_shown(git("diff", "--no-color", "--full-index", old, new))
    assert set(files) == set(FILES) and len(widths) == len(FILES) and (generated, pics) == ([], {}), "no line makes a file that is not there"
    for name, (before, after) in FILES.items():
        assert blobs[files[name]] == as_shown(after), name
        assert text.count(f"diff --git a/{name} b/{name}\n") == 1
    crlf = text.split("diff --git a/crlf.txt b/crlf.txt\n")[1].split("diff --git ")[0]
    assert re.findall(r"^[ +-]\w.*", crlf, re.M) == [" one", "-two", "+three"], "a CRLF file shows no CR"


def test_a_commit_s_subject_may_hold_other_line_breaks(repo):
    path, _, old, new = repo
    found, = gitread.commits(str(path), {}, "A1", new, [old])
    assert found["subject"] == "after \r \u2028 a\x0cb \x1c c \x1f d"


def test_a_file_name_with_a_cr_is_refused_by_name(tmp_path):
    def git(*args):
        subprocess.run(["git", "-C", str(tmp_path), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True)
    git("init", "-q")
    git("commit", "-q", "--allow-empty", "-m", "before")
    (tmp_path / "glow\rdiff --git a").write_text("one\n")
    git("add", "-A")
    git("commit", "-q", "-m", "after")
    with pytest.raises(SystemExit, match="here: file names git quotes"):
        gitread.diff(str(tmp_path), {}, "here", "HEAD~1", "HEAD")


@pytest.mark.parametrize("end", BREAKS)
def test_syntax_colours_stay_on_their_lines_after_another_line_break(end):
    assert syntax.highlight("a.py", f"x = 1{end}# glow\ndef f(): return 'glow'\n").split("\n")[1:] == syntax.highlight("a.py", "x = 1\ndef f(): return 'glow'\n").split("\n")[1:]
