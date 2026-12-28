import base64
import json
import re
import struct
import subprocess
import zlib

import pytest

import build
import layout
import pictures
from tests.page_data import data_of

# Real files, 7 pixels wide and 5 high, written by ImageMagick.
REAL = {"png": "iVBORw0KGgoAAAANSUhEUgAAAAcAAAAFEAIAAABWaL3MAAAAKklEQVQI12P8/5+BSMBygIGBwYE4pQcZiVZ6gIGBwZ4oRzAyMDAwEOdeAMl6CAtLdBpMAAAAAElFTkSuQmCC",
        "jpg": "/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8"
               "fHx8fHx8fHz/wAARCAAFAAcDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAWEAEBAQAAAAAAAAAAAAAAAAAAAhT/xAAVAQEBAAAAAAAAAAAAAAAAAAABBv/EABkRAAIDAQAAAAAAAAAAAAAAAAABAxRSBP/aAAwDAQACEQMRAD8AndNgKanz4Q259M//2Q==",
        "jpg progressive": "/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wgA"
               "RCAAFAAcDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAv/EABUBAQEAAAAAAAAAAAAAAAAAAAID/9oADAMBAAIQAxAAAAEG3//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAA"
               "AAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//aAAwDAQACAAMAAAAQn//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Qf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Qf"
               "//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8Qf//Z",
        "gif": "R0lGODlhBwAFAPAAAP8AAAAAACH5BAAAAAAAIf8LSW1hZ2VNYWdpY2sOZ2FtbWE9MC40NTQ1NDUALAAAAAAHAAUAAAIFhI+puwUAOw==",
        "webp": "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoHAAUAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA=",
        "webp lossless": "UklGRhwAAABXRUJQVlA4TA8AAAAvBgABAAcQ/Y/+ByKi/wEA",
        "webp extended": "UklGRmAAAABXRUJQVlA4WAoAAAAQAAAABgAABAAAQUxQSAoAAAABB1DAiAhERP8DVlA4IDAAAADQAQCdASoHAAUAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA="}
REAL = {name: base64.b64decode(text) for name, text in REAL.items()}


@pytest.mark.parametrize("name", REAL)
def test_the_first_bytes_tell_the_kind_and_the_size(name):
    assert pictures.header(REAL[name]) == (name.split()[0], 7, 5)


@pytest.mark.parametrize("name", REAL)
def test_a_file_cut_off_before_its_size_is_not_a_picture(name):
    data = REAL[name]
    found = [pictures.header(data[:n]) for n in range(len(data) + 1)]
    assert set(found) == {None, pictures.header(data)} and found[:10] == [None] * 10


def test_a_jpeg_may_have_padding_before_a_marker():
    assert pictures.header(REAL["jpg"][:2] + b"\xff\xff\xff" + REAL["jpg"][2:]) == ("jpg", 7, 5)


@pytest.mark.parametrize("data", [
    b"", b"<svg xmlns='http://www.w3.org/2000/svg' width='7' height='5'/>", b"<script>window.__pwn=1</script>",
    b"version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 9\n",
    b"\x89PNG\r\n\x1a\n kryptonite, and no header at all",
    b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", 0, 5), b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", 7, 0),
    b"GIF8 is how this text starts", b"RIFF\0\0\0\0WAVEfmt " + bytes(40), b"RIFF\0\0\0\0WEBPjunk" + bytes(40),
    b"\xff\xd8\xff\xe0\0\0" + bytes(40), b"\xff\xd8" + b"\xff" * 40, b"\xff\xd8\xff\xd9" + REAL["jpg"][2:]], ids=lambda data: repr(data[:24]))
def test_what_only_looks_like_a_picture_is_none(data):
    assert pictures.header(data) is None


def webp(canvas, name, body):
    """A WebP with a canvas of its own (VP8X), then one chunk."""
    size = b"".join(struct.pack("<I", n - 1)[:3] for n in canvas)
    return b"RIFF\0\0\0\0WEBPVP8X" + struct.pack("<II", 10, 0) + size + b"EXIF\3\0\0\0odd\0" + name + struct.pack("<I", len(body)) + body


def anmf(*numbers):
    """The start of a frame of an animated WebP: left and top (halved), width and height (one less)."""
    return b"".join(struct.pack("<I", n)[:3] for n in numbers) + bytes(40)


def frame(width, height):
    """A JPEG's frame header."""
    return b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, height, width, 1) + b"\1\x11\0"


GIF, VP8, JPG = REAL["gif"], REAL["webp"][20:], REAL["jpg"]
AT = GIF.index(b"\x2c\0\0\0\0\7\0\5\0")  # the GIF's first frame: left, top, width, height


@pytest.mark.parametrize("data, says", [
    (GIF[:6] + struct.pack("<HH", 6, 5) + GIF[10:], None), (GIF[:6] + struct.pack("<HH", 7, 4) + GIF[10:], None),
    (GIF[:AT + 1] + struct.pack("<HH", 1, 0) + GIF[AT + 5:], None), (GIF[:AT + 1] + struct.pack("<HH", 0, 1) + GIF[AT + 5:], None),
    (GIF[:6] + struct.pack("<HH", 8, 6) + GIF[10:AT + 1] + struct.pack("<HH", 1, 1) + GIF[AT + 5:], ("gif", 8, 6)),
    (GIF[:AT] + b";", None),
    (webp((7, 5), b"VP8 ", VP8), ("webp", 7, 5)), (webp((6, 5), b"VP8 ", VP8), None), (webp((70, 50), b"VP8 ", VP8), None), (webp((6, 5), b"VP8L", REAL["webp lossless"][20:]), None),
    (webp((9, 9), b"ANMF", anmf(1, 2, 6, 4)), ("webp", 9, 9)), (webp((8, 9), b"ANMF", anmf(1, 2, 6, 4)), None), (webp((9, 8), b"ANMF", anmf(1, 2, 6, 4)), None),
    (JPG[:2] + frame(90, 60) + JPG[2:], None), (JPG[:2] + frame(7, 5) + JPG[2:], ("jpg", 7, 5))],
    ids=["GIF frame too wide", "GIF frame too high", "GIF frame too far right", "GIF frame too low", "GIF frame inside", "GIF without a frame",
         "WebP as its canvas", "WebP over its canvas", "WebP under its canvas", "lossless WebP over its canvas", "WebP frame inside", "WebP frame too wide", "WebP frame too high",
         "JPEG with two sizes", "JPEG with one size, told twice"])
def test_a_file_that_gives_two_sizes_which_disagree_is_no_picture(data, says):
    assert pictures.header(data) == says


def png(width, height, level=0, extra=b""):
    """A real PNG of one colour; `extra` bytes after its end make it a different, longer file."""
    def chunk(name, body):
        return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress((b"\0" + bytes([200, level, 90]) * width) * height)) + chunk(b"IEND", b"") + extra)


@pytest.fixture
def built(tmp_path, capsys):
    """built(before, after, **node): a page of node A1, whose one commit turns the files `before` into `after` ({path: bytes, or where a symlink points}); its data, stdout and stderr."""
    repo = tmp_path / "repo"

    def git(*args):
        return subprocess.run(["git", "-C", str(repo), "-c", "user.name=Ada", "-c", "user.email=ada@example.com", *args], check=True, capture_output=True, text=True).stdout

    def commit(files):
        for old in repo.iterdir():
            if old.name != ".git":
                old.unlink()
        for path, data in files.items():
            (repo / path).symlink_to(data) if isinstance(data, str) else (repo / path).write_bytes(data)
        git("add", "-A")
        git("commit", "-q", "--allow-empty", "-m", "glow")

    def make(before, after, **node):
        subprocess.run(["git", "init", "-q", "-b", "main", str(repo)], check=True)
        commit(before)
        git("checkout", "-q", "-b", "topic")
        commit(after)
        (tmp_path / "stack.json").write_text(json.dumps({"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "topic", **node}]}))
        build.build(tmp_path / "stack.json", tmp_path / "out.html")
        return data_of(tmp_path / "out.html"), *capsys.readouterr()
    return make


def paths(diff):
    """The path of each section of a diff, by the section's number, which is what its pictures and widths are kept by."""
    return re.findall(r"^diff --git .* b/(.*)$", diff["diff"], re.M)


def sides(data):
    """{path: [old side, new side]} of A1's whole diff, each side its picture, None if there is no such side, or "not a picture"."""
    a1 = data["nodes"][0]
    return {paths(a1)[int(i)]: [blob and data["pictures"].get(blob, "not a picture") for blob in both] for i, both in a1["pics"].items()}


def test_a_changed_an_added_a_deleted_and_a_renamed_picture(built, tmp_path):
    a, b, c, d = png(8, 6), png(9, 6), png(10, 6), png(11, 6)
    data, out, err = built({"changed.png": a, "deleted.png": c, "old.png": d, "same.txt": b"x\n"}, {"changed.png": b, "added.png": a, "new.png": d, "same.txt": b"y\n"})
    got = sides(data)
    assert {path: [side and (side["w"], side["h"], side["size"]) for side in both] for path, both in got.items()} == {
        "changed.png": [(8, 6, len(a)), (9, 6, len(b))], "added.png": [None, (8, 6, len(a))],
        "deleted.png": [(10, 6, len(c)), None], "new.png": [(11, 6, len(d)), (11, 6, len(d))]}
    assert data["nodes"][0]["commits"][0]["pics"] == data["nodes"][0]["pics"], "a commit's diff has them too"
    names = {side["src"]: side for both in got.values() for side in both if side}
    assert out.split() == sorted(names) and len(names) == 4, "one file for each blob, and the build names them"
    assert sorted(f"img/{p.name}" for p in (tmp_path / "img").iterdir()) == sorted(names)
    assert (tmp_path / got["changed.png"][1]["src"]).read_bytes() == b
    assert err == ""


def test_a_box_is_as_wide_as_its_pictures_side_by_side(built):
    data, _, _ = built({"both.png": png(300, 9), "gone.png": png(480, 9), "old.png": png(400, 9), "small.png": png(8, 9), "vast.png": png(3000, 9)},
                       {"both.png": png(340, 9), "new.png": png(400, 9), "small.png": png(9, 9), "vast.png": png(3001, 9)})
    want = {"both.png": 80, "gone.png": 60, "new.png": 50, "small.png": layout.MIN, "vast.png": layout.MAX}  # 8 pixels a character; the same picture under a new name shows once
    for diff in data["nodes"][0], data["nodes"][0]["commits"][0]:
        assert {path: width - layout.GUTTER for path, width in zip(paths(diff), diff["widths"])} == want


def test_a_symlink_that_becomes_a_picture_or_the_other_way_round_is_two_sections_each_with_its_own_side(built):
    data, out, _ = built({"in.png": "target", "out.png": png(480, 9)}, {"in.png": png(640, 9), "out.png": "target"})
    for diff in data["nodes"][0], data["nodes"][0]["commits"][0]:
        assert paths(diff) == ["in.png", "in.png", "out.png", "out.png"]
        shown = {i: [blob and data["pictures"][blob]["w"] for blob in both] for i, both in diff["pics"].items()}
        assert shown == {"1": [None, 640], "2": [480, None]}, "the symlink's sections have a line, and no picture"
        assert [w - layout.GUTTER for w in diff["widths"]] == [layout.MIN, 80, 60, layout.MIN]
    assert len(out.split()) == 2


def test_a_line_of_a_file_is_never_read_as_the_head_of_a_section(built):
    text = "glow\x0cdiff --git a/x b/fake.png\x0cindex 1..2\u2028Binary files a and b differ\n".encode()
    data, _, _ = built({}, {"a.txt": text, "b.png": png(8, 6)})
    assert list(data["nodes"][0]["files"]) == ["a.txt"] and list(data["nodes"][0]["pics"]) == ["1"]


def test_a_renamed_picture_that_also_changed_has_both_sides(built):
    old = png(40, 30, extra=bytes(range(256)) * 8)
    data, _, _ = built({"old.png": old}, {"new.png": old + b"!"})
    (before, after), = sides(data).values()
    assert before["size"] + 1 == after["size"]


def test_the_bytes_decide_and_not_the_name(built, tmp_path):
    data, out, _ = built({"half.png": b"\0<script>"}, {"fake.png": b"\0<script>window.__pwn=1</script>", "real.txt": png(8, 6), "x.svg": b"<svg xmlns='http://www.w3.org/2000/svg'/>", "half.png": png(9, 6)})
    got = sides(data)
    assert set(got) == {"real.txt", "half.png"}, "a file that is no picture on either side has none, whatever its name"
    assert got["real.txt"][1]["src"].endswith(".png") and got["half.png"][0] == "not a picture"
    assert len(out.split()) == len(list((tmp_path / "img").iterdir())) == 2


def test_a_generated_picture_is_left_out_like_generated_text(built, tmp_path):
    data, out, _ = built({}, {"plot.png": png(8, 6), ".gitattributes": b"plot.png linguist-generated\n"})
    assert (sides(data), out, (tmp_path / "img").exists()) == ({}, "", False)


@pytest.mark.parametrize("limit, value, says", [("COUNT", 1, "at most 1 pictures"), ("LARGEST", 2000, "larger than 0.002 MB"), ("PIXELS", 60, "10 × 7 pixels"), ("ALL", 2300, "0.0023 MB together")])
def test_a_picture_over_a_limit_says_why_and_is_not_written(built, monkeypatch, tmp_path, limit, value, says):
    monkeypatch.setattr(pictures, limit, value)
    small, big = png(8, 6), png(10, 7, extra=bytes(2200))
    data, out, err = built({}, {"a.png": small, "b.png": big})
    got = sides(data)
    assert set(got["b.png"][1]) == {"why"} and says in got["b.png"][1]["why"] and "not shown" in got["b.png"][1]["why"]
    assert out.split() == [got["a.png"][1]["src"]] == [f"img/{p.name}" for p in (tmp_path / "img").iterdir()]
    assert err.count("b.png") == 1 and got["b.png"][1]["why"] in err, "said once, though the whole diff and the commit both have it"


def test_a_picture_of_a_description_counts_and_obeys_the_same_limits(built, monkeypatch):
    monkeypatch.setattr(pictures, "LARGEST", 2000)
    data, out, err = built({}, {"a.png": png(8, 6), "b.png": png(10, 7, extra=bytes(2200))}, description="![a](a.png) ![b](b.png)")
    assert data["nodes"][0]["desc"].count("<img") == 1 and len(out.split()) == 1
    assert "b.png: This picture is larger than" in err
