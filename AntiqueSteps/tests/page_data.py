import json
import re


def data_of(path):
    """The build data (title, nodes, blobs, ...) embedded in a built page, or in its DOM dumped by Chromium."""
    with open(path) as page:
        return json.loads(re.search(r'<script type="application/json" id="data">(.*?)</script>', page.read(), re.S).group(1))
