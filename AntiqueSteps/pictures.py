"""What a picture's own bytes say it is, and which pictures a page may have. They come from a branch under review, so its file name counts for nothing, and a header that makes no sense is no picture."""

import struct

# An artifact's `publish_files` takes at most 256 files a call, 32 MiB a file and 64 MiB in all: these leave room for the page itself, which may have 16 MiB.
COUNT = 200  # pictures of a page
LARGEST, ALL = 5_000_000, 50_000_000  # bytes: one picture, and all of a page
PIXELS = 50_000_000  # a file of a few kB can unpack to gigabytes in the reader's browser


def header(data):
    """(kind, width, height) of a PNG, JPEG, GIF or WebP file from its first bytes, else None. Not SVG: it can hold scripts, which run when the file is opened."""
    # shortcut: a JPEG's EXIF rotation is not read, so the page gives such a photo's sides the wrong way round and shows it small until it is pressed; read tag 0x0112 if photos matter
    try:
        kind, width, height = _header(data)
    except (struct.error, IndexError):  # cut off
        return None
    return (kind, width, height) if kind and width and height else None


def refused(size, width, height, taken):
    """Why a picture is left out of a page that already has pictures of the sizes `taken`, as a sentence for its box, or None."""
    if size > LARGEST:
        return f"This picture is larger than {LARGEST / 1e6:g} MB, so it is not shown."
    if width * height > PIXELS:
        return f"This picture is {width} × {height} pixels, too many for a browser to unpack, so it is not shown."
    if len(taken) >= COUNT:
        return f"A page may have at most {COUNT} pictures, and this one is over that, so it is not shown."
    if sum(taken) + size > ALL:
        return f"The pictures of a page may take {ALL / 1e6:g} MB together, and this one no longer fits, so it is not shown."
    return None


def _header(data):
    if data.startswith(b"\x89PNG\r\n\x1a\n") and data[12:16] == b"IHDR":
        return "png", *struct.unpack_from(">II", data, 16)
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif", *struct.unpack_from("<HH", data, 6)
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        if data[12:16] == b"VP8X":  # two 24-bit numbers, each one less than the size
            a, b, c, d, e, f = struct.unpack_from("6B", data, 24)
            return "webp", (a | b << 8 | c << 16) + 1, (d | e << 8 | f << 16) + 1
        if data[12:16] == b"VP8L" and data[20] == 0x2F:  # two 14-bit numbers, each one less than the size
            bits, = struct.unpack_from("<I", data, 21)
            return "webp", (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
        if data[12:16] == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
            width, height = struct.unpack_from("<HH", data, 26)
            return "webp", width & 0x3FFF, height & 0x3FFF
    if data.startswith(b"\xff\xd8\xff"):
        at = 2  # over the segments, to the one that starts a frame
        while data[at] == 0xFF and (marker := data[at + 1]) >= 0xC0 and not 0xD0 <= marker <= 0xDA:
            if marker == 0xFF:  # padding
                at += 1
                continue
            length, = struct.unpack_from(">H", data, at + 2)
            if marker not in (0xC4, 0xC8, 0xCC) and marker < 0xD0:
                height, width = struct.unpack_from(">HH", data, at + 5)
                return "jpg", width, height
            if length < 2:
                break
            at += 2 + length
    return None, 0, 0
