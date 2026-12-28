"""What a picture's own bytes say it is, and which pictures a page may have. They come from a branch under review, so its file name counts for nothing, and a header that makes no sense is no picture."""

import struct

# An artifact's `publish_files` takes at most 256 files a call, 32 MiB a file and 64 MiB in all: these leave room for the page itself, which may have 16 MiB.
COUNT = 200  # pictures of a page
LARGEST, ALL = 5_000_000, 50_000_000  # bytes: one picture, and all of a page
PIXELS = 50_000_000  # a file of a few kB can unpack to gigabytes in the reader's browser


def header(data):
    """(kind, width, height) of a PNG, JPEG, GIF or WebP file, else None, also when the file gives two sizes that disagree, since a browser may go by the one that no limit saw. Not SVG: it can hold scripts, which run when the file is opened."""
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
        width, height, flags = struct.unpack_from("<HHB", data, 6)
        at = 13 + (3 << (flags & 7) + 1 if flags & 0x80 else 0)  # after the colours
        while data[at] == 0x21:  # over the extensions, each in blocks up to an empty one
            at += 2
            while data[at]:
                at += 1 + data[at]
            at += 1
        separator, left, top, w, h = struct.unpack_from("<BHHHH", data, at)
        if separator == 0x2C and left + w <= width and top + h <= height:  # else a browser makes the picture as large as the frame needs
            return "gif", width, height
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", *_webp(data)
    if data.startswith(b"\xff\xd8\xff"):
        at, sizes = 2, set()  # over the segments, to the picture itself
        while data[at] == 0xFF and (marker := data[at + 1]) >= 0xC0 and not 0xD0 <= marker <= 0xD9:
            if marker == 0xFF:  # padding
                at += 1
                continue
            if marker == 0xDA:
                (height, width), = sizes if len(sizes) == 1 else [(0, 0)]
                return "jpg", width, height
            length, = struct.unpack_from(">H", data, at + 2)
            if marker not in (0xC4, 0xC8, 0xCC) and marker < 0xD0:
                sizes.add(struct.unpack_from(">HH", data, at + 5))
            if length < 2:
                break
            at += 2 + length
    return None, 0, 0


def _webp(data):
    """(width, height) of a WebP, (0, 0) if its canvas and its first image disagree."""
    def u24(at):
        return int.from_bytes(data[at:at + 3], "little")
    at, canvas = 12, None
    if data[12:16] == b"VP8X":
        canvas, at = (u24(24) + 1, u24(27) + 1), 30
        while data[at:at + 4] not in (b"VP8 ", b"VP8L", b"ANMF"):
            length, = struct.unpack_from("<I", data, at + 4)
            at += 8 + length + length % 2
    if canvas and data[at:at + 4] == b"ANMF":
        left, top, width, height = 2 * u24(at + 8), 2 * u24(at + 11), u24(at + 14) + 1, u24(at + 17) + 1
        return canvas if left + width <= canvas[0] and top + height <= canvas[1] else (0, 0)
    size = 0, 0
    if data[at:at + 4] == b"VP8L" and data[at + 8] == 0x2F:  # two 14-bit numbers, each one less than the size
        bits, = struct.unpack_from("<I", data, at + 9)
        size = (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
    elif data[at:at + 4] == b"VP8 " and data[at + 11:at + 14] == b"\x9d\x01\x2a":
        width, height = struct.unpack_from("<HH", data, at + 14)
        size = width & 0x3FFF, height & 0x3FFF
    return size if canvas in (None, size) else (0, 0)
