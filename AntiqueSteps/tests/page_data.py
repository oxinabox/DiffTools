import json
import re


def texts(lines, blobs):
    """{blob: text} from build.line_table's result, as linesOf (js/files.js) reads it."""
    return {blob: "\n".join(line for start, count in zip(runs[::2], runs[1::2]) for line in lines[start:start + count]) for blob, runs in blobs.items()}


def data_of(path):
    """The build data (title, nodes, blobs, ...) embedded in a built page, or in its DOM dumped by Chromium; `blobs` as {blob: text}."""
    with open(path) as page:
        data = json.loads(re.search(r'<script type="application/json" id="data">(.*?)</script>', page.read(), re.S).group(1))
    return {**data, "blobs": texts(data["lines"], data["blobs"])}
