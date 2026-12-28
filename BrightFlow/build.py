#!/usr/bin/env python3
"""Build a BrightFlow page: `build.py proposals.json out.html`. Diff paths in the config are relative to it."""

import json
import sys
from pathlib import Path

HERE = Path(__file__).parent


class UnembeddableDiffError(Exception):
    def __init__(self, path, what):
        self.path = path
        self.what = what

    def __str__(self):
        return f"{self.path} contains {self.what}, which cannot be embedded in the page"


def build(config_path, out_path):
    config_path = Path(config_path)
    config = json.loads(config_path.read_text())
    blocks = []
    for proposal in config["proposals"]:
        diff_path = config_path.parent / proposal.pop("diff")
        # Only LF ends a line for git, but text mode and HTML end one at a lone CR too, which hid the rest of the line: show it.
        # "replace": a file that is not UTF-8 must not stop the build.
        diff = diff_path.read_bytes().decode("utf-8", "replace").replace("\r\n", "\n").replace("\r", "␍")
        tags = diff.lower()  # HTML ignores case
        if "</script" in tags:
            raise UnembeddableDiffError(diff_path, "'</script'")
        # After these the block's own </script> does not end it, and the page is empty; a later --> undoes that.
        if "<script" in tags.rpartition("-->")[2].partition("<!--")[2]:
            raise UnembeddableDiffError(diff_path, "'<!--' and then '<script', with no '-->' after them")
        blocks.append(f'<script type="text/plain" id="diff-{proposal["id"]}">{diff}</script>')
    config_json = json.dumps(config).replace("<", "\\u003c")
    blocks.append(f'<script type="application/json" id="config">{config_json}</script>')
    # the shared diff parser goes in first, so a placeholder-like string in the title or a diff is not replaced
    page = (HERE / "page.html").read_text().replace("/*DIFF*/", (HERE.parent / "shared" / "diff.js").read_text())
    page = page.replace("<!--TITLE-->", config["page"]["title"]).replace("<!--DATA-->", "\n".join(blocks))
    Path(out_path).write_text(page)


if __name__ == "__main__":
    build(*sys.argv[1:3])
