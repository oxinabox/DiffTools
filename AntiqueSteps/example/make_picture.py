#!/usr/bin/env python3
"""make_picture.py OUT.png WIDTH HEIGHT PEAK: a made-up plot, a glow that rises to PEAK (0 to 1) and fades. Standard library only."""

import math
import struct
import sys
import zlib

PAPER, GRID, INK = b"\xfb\xf7\xec", b"\xdd\xd5\xc0", b"\x1f\x7a\x4d"


def plot(width, height, peak):
    rows = [[GRID if x % 80 == 0 or y % 80 == 0 else PAPER for x in range(width)] for y in range(height)]
    last = height - 1
    for x in range(width):
        t = 10 * x / width
        y = int((height - 1) * (1 - peak * t * math.exp(1 - t / 2) / 2))
        for k in range(max(0, min(y, last) - 2), min(height, max(y, last) + 3)):
            rows[k][x] = INK
        last = y
    return b"".join(b"\0" + b"".join(row) for row in rows)


def png(width, height, peak):
    def chunk(name, body):
        return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(plot(width, height, peak), 9)) + chunk(b"IEND", b""))


if __name__ == "__main__":
    with open(sys.argv[1], "wb") as out:
        out.write(png(int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])))
