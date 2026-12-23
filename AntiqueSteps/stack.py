import re


def validate(stack, selected=None, themes=("library",)):
    """Refuse a stack.json or --node (one id, or None) the build cannot use, before any git call. `themes` are the ids of the theme files
    that exist. Raises SystemExit with the reason."""
    if "theme" in stack and stack["theme"] not in themes:
        raise SystemExit(f"theme {stack['theme']!r} is not one of the themes: {', '.join(themes)}")
    # values starting with "-" would reach git as options
    if stack["repo"].startswith("-") or stack["main"].startswith("-"):
        raise SystemExit("repo and main must not start with '-'")
    nodes = {n["id"]: n for n in stack["nodes"]}
    if len(nodes) < len(stack["nodes"]):
        raise SystemExit("node ids must be unique")
    # every node is checked before any git call, as a node's bases come from its parents' branches
    for n in stack["nodes"]:
        if not re.fullmatch(r"[A-Za-z0-9-]+", n["id"]):
            raise SystemExit(f"node id {n['id']!r}: use only ASCII letters, digits and hyphens")
        # ids are parts of database document ids (v-<node>), which hold at most 200 bytes
        if len(n["id"]) > 100:
            raise SystemExit(f"node id {n['id']!r} is {len(n['id'])} characters long: use at most 100")
        if n.get("branch", "").startswith("-"):
            raise SystemExit(f"node {n['id']}: branch {n['branch']!r} must not start with '-'")
        if unknown := set(n.get("parents", [])) - nodes.keys():
            raise SystemExit(f"node {n['id']} has unknown parents {unknown}")
        # a step with no branch yet is pending: drawn, nothing to review, so nothing to diff a child against
        if "branch" in n and (pending := [p for p in n.get("parents", []) if "branch" not in nodes[p]]):
            raise SystemExit(f"node {n['id']} has a branch but its parents {pending} are pending, so it has nothing to diff against")
    # a node that is its own ancestor has no column in the diagram
    done = set()

    def walk(node_id, path):
        if node_id in path:
            raise SystemExit(f"parents form a cycle: {' -> '.join(path[path.index(node_id):] + [node_id])}")
        if node_id not in done:
            for p in nodes[node_id].get("parents", []):
                walk(p, path + [node_id])
            done.add(node_id)
    for n in stack["nodes"]:
        walk(n["id"], [])
    if selected and "," in selected:
        raise SystemExit(f"--node takes one node id, not a list ({selected!r}); the page shows one node at a time")
    if selected and selected not in {n["id"] for n in stack["nodes"] if "branch" in n}:
        raise SystemExit(f"--node has an unknown or pending id {selected!r}")
