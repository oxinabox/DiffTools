#!/usr/bin/env bash
# Self-check: builds the example stack in a temp dir, renders it in headless Chromium, and checks the
# nodes, commit groups, red/green rows, the green move ribbon and click-to-toggle on the diagram. Needs git, python3 and chromium ($CHROMIUM).
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
example/make_repo.sh "$tmp/repo" >/dev/null
cp example/stack.json example/notes.json "$tmp"
python3 build.py "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json" --nodes A1,A2,C1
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
const pre = document.createElement("pre"); pre.id = "probe"; pre.textContent = JSON.stringify(log); document.body.append(pre);
JS
sed -i 's#</body>#<script src="probe.js"></script></body>#' "$tmp/index.html"
"${CHROMIUM:-chromium}" --headless --disable-gpu --window-size=1400,1000 --virtual-time-budget=5000 --dump-dom "file://$tmp/index.html" 2>/dev/null >"$tmp/dom.html"
python3 - "$tmp/dom.html" <<'PY'
import html, json, re, sys
dom = open(sys.argv[1]).read()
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
expect(a1.count('<details id="c-A1-') == 2, "A1 groups its two commits")
expect(c1.count('<details id="c-C1-') == 2, "C1 groups its merge and its own commit, not A2's or B1's")
for cls in ['row d"', 'row a"', 'row m d"', 'row m a"']:
    expect(f'class="{cls}' in a1, f"A1 has class {cls}")
expect(re.search(r'id="A1-all"><svg[^>]*>[\s\S]*?class="ribbon"', a1), "A1's move is drawn as a ribbon")
expect(".ribbon{fill:var(--movln)" in dom and "--movln:light-dark(#2a7a46,#5fcf86)" in dom, "the ribbon is green")
expect("kryptonite constant moves" in a1 and "named the old location" in a1, "notes attach to their lines")
expect("Notes on lines outside this diff" in section("A2"), "a note off the diff is still shown")
unticked = {"box": False, "hidden": True, "off": True, "aria": "false"}
ticked = {"box": True, "hidden": False, "off": False, "aria": "true"}
probe = json.loads(html.unescape(re.search(r'<pre id="probe">(.*?)</pre>', dom).group(1)))
expect([{k: s[k] for k in ticked} for s in probe] == [unticked, ticked, unticked, ticked], f"clicking a book, then Space and Enter on it, toggles its node: {probe}")
expect(probe[2]["focus"] == probe[3]["focus"] == "book-A2", "a book keeps focus when toggled")
print("AntiqueSteps check ok")
PY
