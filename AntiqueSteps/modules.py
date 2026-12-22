"""The files build.py joins into the page: CSS and JS modules, and the themes in css/themes/ (one self-contained file each)."""

import re
from pathlib import Path

THEMES = Path(__file__).parent / "css" / "themes"
DEFAULT = "library"
# A theme file is offline and cannot end the <style> element: no remote URL, no @import, and no url() that is not a data: URI or a #fragment
# (so not //host/x either, which is https on an https page). An SVG data URI writes its xmlns as http%3A//...
REFUSED = r"(?i)</style|https?://|@import|url\(\s*(?![\"']?(?:data:|#))|image-set\(|\bsrc\(|\bimage\(|cross-fade\(|\\"


def modules(paths, closing):
    """The files' text, joined as written; a file holding `closing` (a regex) would end its element early, so it is refused."""
    texts = [path.read_text() for path in paths]
    for path, text in zip(paths, texts):
        if re.search(closing, text):
            raise SystemExit(f"{path} holds {re.search(closing, text).group(0)!r}, which would end its element early")
    return "\n".join(texts)  # a newline between files, so a last-line comment cannot swallow the next file


def theme_files():
    """Every css/themes/*.css, in sorted order: a theme is found by being there, so adding one edits no list."""
    return sorted(THEMES.glob("*.css"))


def listing(files=None):
    """[{"id", "name"}] for each theme file: the id is the file name, the display name is line 1, `/* Name */`. Refuses a malformed file."""
    out = []
    for path in files or theme_files():
        name = re.fullmatch(r"/\* (.+?) \*/", path.read_text().split("\n", 1)[0])
        if not name or not re.fullmatch(r"[a-z0-9-]+", path.stem):
            raise SystemExit(f"{path}: the file name must be lowercase letters, digits and hyphens, and line 1 `/* Display Name */`")
        out.append({"id": path.stem, "name": name.group(1)})
    if DEFAULT not in [t["id"] for t in out]:
        raise SystemExit(f"{THEMES / (DEFAULT + '.css')} is missing: it is the theme a stack uses when its stack.json names none")
    return out
