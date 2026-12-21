#!/usr/bin/env bash
# Self-check: builds the example stack in a temp dir, renders it in headless Chromium, and checks the nodes,
# commit groups, red/green rows, the move ribbons and their greedy file order, and click-to-toggle on the diagram.
# Needs git, python3 and chromium ($CHROMIUM).
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
example/make_repo.sh "$tmp/repo" >/dev/null
cp example/stack.json example/notes.json "$tmp"
python3 build.py "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json" --nodes A1,A2,C1

# Stacks build.py must refuse: a duplicate id, a branch git would read as an option, and a path git quotes.
fails() { # STACK_JSON EXPECTED_MESSAGE
    echo "$1" >"$tmp/bad.json"
    if python3 build.py "$tmp/bad.json" "$tmp/bad.html" 2>"$tmp/bad.err"; then echo "AntiqueSteps check failed: built $1" >&2; exit 1; fi
    grep -q "$2" "$tmp/bad.err" || { echo "AntiqueSteps check failed: expected '$2', got: $(cat "$tmp/bad.err")" >&2; exit 1; }
}
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}]}' "unique"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "-x"}]}' "must not start with '-'"
git -C "$tmp" init -q -b main quoted && git -C "$tmp/quoted" commit -q --allow-empty -m start
git -C "$tmp/quoted" checkout -qb tabbed && printf 'kryptonite\n' >"$tmp/quoted/a"$'\t'"b" && git -C "$tmp/quoted" add -A
git -C "$tmp/quoted" -c user.name=Ada -c user.email=ada@example.com commit -qm tab
fails '{"repo": "quoted", "main": "main", "nodes": [{"id": "Q", "branch": "tabbed"}]}' "not supported"
# Clicks and keys on the diagram's books, run after the page script; it logs each node's state into #probe.
cat >"$tmp/probe.js" <<'JS'
const st = id => { const bk = document.getElementById("book-" + id);
  return { box: document.querySelector(`#catalogue input[value="${id}"]`).checked, hidden: document.getElementById("node-" + id).hidden,
           off: bk.classList.contains("off"), aria: bk.getAttribute("aria-checked"), focus: document.activeElement.id } };
const click = id => document.getElementById("book-" + id).dispatchEvent(new MouseEvent("click", { bubbles: true }));
const key = (id, k) => { const bk = document.getElementById("book-" + id); bk.focus(); bk.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })) };
const log = [];
click("A1"); log.push(st("A1")); click("A1"); log.push(st("A1"));
key("A2", " "); log.push(st("A2")); key("A2", "Enter"); log.push(st("A2"));
const bg = s => getComputedStyle(document.querySelector("#A1-all " + s)).backgroundColor;
const colours = { movedFrom: bg(".row.m.d"), removed: bg(".row.d:not(.m)"), movedTo: bg(".row.m.a"), added: bg(".row.a:not(.m)") };
const pre = document.createElement("pre"); pre.id = "probe"; pre.textContent = JSON.stringify({ log, colours }); document.body.append(pre);
JS
sed -i 's#</body>#<script src="probe.js"></script></body>#' "$tmp/index.html"
render() { "${CHROMIUM:-chromium}" --headless --disable-gpu --window-size=1400,1000 --virtual-time-budget=5000 --dump-dom "file://$tmp/index.html$1" 2>/dev/null; }
render "" >"$tmp/dom.html"
render "?order=original" >"$tmp/original.html"
python3 - "$tmp/dom.html" "$tmp/original.html" <<'PY'
import html, json, re, sys
dom, original = (open(p).read() for p in sys.argv[1:3])
def section(node):
    return re.search(rf'<section [^>]*id="node-{node}"[\s\S]*?</section>', dom).group(0)
def expect(ok, what):
    if not ok:
        sys.exit(f"AntiqueSteps check failed: {what}")
for node in ["A1", "A2", "B1", "C1"]:
    expect(f'id="book-{node}"' in dom, f"diagram has {node}")
expect(re.search(r'class="book [a-z]+ off" id="book-B1"', dom), "unselected B1 is greyed in the diagram")
expect(re.search(r'id="node-B1"[^>]*hidden', dom) and not re.search(r'id="node-A1"[^>]*hidden', dom), "only selected nodes are shown")
a1, c1 = section("A1"), section("C1")
expect(a1.count('<details id="c-A1-') == 3, "A1 groups its three commits")
expect(c1.count('<details id="c-C1-') == 2, "C1 groups its merge and its own commit, not A2's or B1's")
whole = lambda node: section(node).split(f'id="{node}-all"')[1]
expect("Amounts in mmol" in whole("B1") and "Amounts in mmol" not in whole("C1") and "example.py" in whole("C1"),
       "C1's whole diff is against the merge of A2 and B1, so it leaves out B1's change")
for cls in ['row d"', 'row a"', 'row m d"', 'row m a"']:
    expect(f'class="{cls}' in a1, f"A1 has class {cls}")
expect(len(re.findall(r'class="ribbon" fill="url\(#rg-A1-all\)"', a1)) == 3, "A1's three moves are drawn as ribbons")
expect('style="stop-color:var(--del)"' in a1 and 'style="stop-color:var(--add)"' in a1, "ribbons run from the removed red to the added green")
expect(not re.search(r"8a4dff|c3a2ff|b388ff|purple|--mov", dom, re.I), "no BrightFlow purple")
expect("kryptonite constant moves" in a1 and "named the old location" in a1, "notes attach to their lines")
expect("Notes on lines outside this diff" in section("A2"), "a note off the diff is still shown")
probe = json.loads(html.unescape(re.search(r'<pre id="probe">(.*?)</pre>', dom).group(1)))
c = probe["colours"]
expect(c["movedFrom"] == c["removed"] != c["movedTo"] == c["added"], f"moved lines use the removed and added colours: {c}")
unticked = {"box": False, "hidden": True, "off": True, "aria": "false"}
ticked = {"box": True, "hidden": False, "off": False, "aria": "true"}
log = probe["log"]
expect([{k: s[k] for k in ticked} for s in log] == [unticked, ticked, unticked, ticked], f"clicking a book, then Space and Enter on it, toggles its node: {log}")
expect(log[2]["focus"] == log[3]["focus"] == "book-A2", "a book keeps focus when toggled")
arrows = [int(re.search(r'id="A1-all" data-arrows="(\d+)"', d).group(1)) for d in (dom, original)]
expect(arrows[0] < arrows[1], f"the greedy file order shortens A1's move arrows: {arrows[0]}px vs {arrows[1]}px in git's order")
print(f"AntiqueSteps check ok (A1 move arrows {arrows[0]}px, {arrows[1]}px in git's order)")
PY
