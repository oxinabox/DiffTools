#!/usr/bin/env bash
# Self-check: builds the example stack in a temp dir, renders it in headless Chromium, and checks the nodes,
# commit groups, red/green rows, the move ribbons and their greedy file order, and click-to-toggle on the diagram.
# Needs git, python3 and chromium ($CHROMIUM).
set -euo pipefail
cd "$(dirname "$0")"
# fixture commits must not depend on the machine's git config
export GIT_AUTHOR_NAME="Ada Example" GIT_AUTHOR_EMAIL=ada@example.com GIT_COMMITTER_NAME="Ada Example" GIT_COMMITTER_EMAIL=ada@example.com
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
example/make_repo.sh "$tmp/repo" >/dev/null
cp example/stack.json example/notes.json "$tmp"
python3 build.py "$tmp/stack.json" "$tmp/index.html" --notes "$tmp/notes.json" --nodes A1,A2,C1

# Stacks build.py must refuse: a duplicate id, a branch git would read as an option, and a path git quotes.
fails() { # STACK_JSON EXPECTED_MESSAGE [BUILD_OPTIONS...]
    echo "$1" >"$tmp/bad.json"
    if python3 build.py "$tmp/bad.json" "$tmp/bad.html" "${@:3}" 2>"$tmp/bad.err"; then echo "AntiqueSteps check failed: built $1" >&2; exit 1; fi
    grep -qF -- "$2" "$tmp/bad.err" || { echo "AntiqueSteps check failed: expected '$2', got: $(cat "$tmp/bad.err")" >&2; exit 1; }
}
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "feeds-a1"}, {"id": "A1", "branch": "feeds-a2"}]}' "node ids must be unique"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "A1", "branch": "-x"}]}' "node A1: branch '-x' must not start with '-'"
# C comes first and names P as its parent, so P's branch must be refused before C uses it
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "C", "branch": "feeds-a2", "parents": ["P"]}, {"id": "P", "branch": "-x"}]}' "node P: branch '-x' must not start with '-'"
# a node with a branch has nothing to diff against when its parent is pending; a pending node has nothing to select
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "P"}, {"id": "R", "branch": "feeds-a1", "parents": ["P"]}]}' "node R has a branch but its parents ['P'] are pending"
fails '{"repo": "repo", "main": "main", "nodes": [{"id": "P"}, {"id": "R", "branch": "feeds-a1"}]}' "--nodes has unknown or pending ids {'P'}" --nodes P
git -C "$tmp" init -q -b main quoted && git -C "$tmp/quoted" commit -q --allow-empty -m start
git -C "$tmp/quoted" checkout -qb tabbed && printf 'kryptonite\n' >"$tmp/quoted/a"$'\t'"b" && git -C "$tmp/quoted" add -A
git -C "$tmp/quoted" commit -qm tab
fails '{"repo": "quoted", "main": "main", "nodes": [{"id": "Q", "branch": "tabbed"}]}' "node Q: file names git quotes, or that contain ' b/', are not supported"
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
// Hidden lines: A2's catalogue.py (f0) hides new lines 10-22 above its second hunk header (r10), and 30-31 below.
const $ = id => document.getElementById(id);
const head = $("A2-all-f0-r10").querySelector("pre.gap"), gap = $("A2-all-f0-g10");
const own = () => [...document.querySelectorAll("#A2-all .row")].filter(r => !r.closest(".gaprows")).map(r => r.id);
const shown = () => ({ hidden: gap.hidden, visible: $("A2-all").innerText.includes("entry_12"), expanded: head.getAttribute("aria-expanded"), focus: document.activeElement === head });
const press = k => { head.focus(); head.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); return shown() };
const reveal = { label: head.textContent, load: shown() }, ownBefore = own();
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.opened = shown();
reveal.rows = [...gap.querySelectorAll(".row")].map(r => [...[...r.children].slice(0, 4).map(c => c.textContent), r.id]);
reveal.ownSame = JSON.stringify(own()) === JSON.stringify(ownBefore) && ownBefore.length > 0;
head.dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.closed = shown();
reveal.enter = press("Enter"); reveal.space = press(" ");
reveal.below = { hidden: $("A2-all-f0-g30").hidden, note: $("A2-all-f0-g30").textContent.includes("opens the lines hidden") };
// A1's lib/alpha.py (f1) hides lines above the code that moves; showing them moves the code, so the ribbon must follow.
const ribbonOnRow = () => { const box = $("A1-all").getBoundingClientRect(), y = $("A1-all-f1-r0").closest(".file").querySelector(".row.m.d").getBoundingClientRect().top - box.top;
  return { y, onRow: [...document.querySelectorAll("#A1-all path.ribbon")].some(p => Math.abs(+p.getAttribute("d").split(" ")[1].split("C")[0] - y) < 1) } };
reveal.ribbonBefore = ribbonOnRow();
$("A1-all-f1-r0").querySelector("pre.gap").dispatchEvent(new MouseEvent("click", { bubbles: true }));
reveal.ribbonAfter = ribbonOnRow();
// Every shown row spans its file box's full scrollable width, so tints reach the edge when a long line scrolls.
const widths = [...document.querySelectorAll("#A1-all .code, #A2-all .code")].map(c => ({ path: c.previousElementSibling.firstChild.textContent,
  scrolls: c.scrollWidth > c.clientWidth, full: [...c.querySelectorAll(".row")].filter(r => r.offsetParent).every(r => r.offsetWidth === c.scrollWidth) }));
const pre = document.createElement("pre"); pre.id = "probe"; pre.textContent = JSON.stringify({ log, colours, reveal, widths }); document.body.append(pre);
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
for node in ["D", "E"]:
    book = re.search(rf'<g [^>]*id="book-{node}"[^>]*>', dom).group(0)
    expect('class="book pending"' in book and "role=" not in book and "tabindex" not in book, f"pending {node} is a plain pending book: {book}")
    expect(not re.search(rf'id="(node-{node}|c-{node}-|{node}-)', dom), f"pending {node} has no section, commits or diff rows")
boxes = re.findall(r'<input type="checkbox" value="([^"$]+)"', dom)
expect(boxes == ["A1", "A2", "B1", "C1"], f"only the nodes with branches have tick boxes: {boxes}")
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
r = probe["reveal"]
expect(r["label"].endswith("· 13 hidden lines above") and r["load"]["hidden"] and not r["load"]["visible"] and r["load"]["expanded"] == "false", f"hidden lines are hidden at load: {r['load']}")
entry = lambda old: 'banner = "</script><b>not markup</b>"' if old == 15 else f'entry_{old:02d} = "item {old:02d}"'
expected = [[str(new - 1), str(new), "", entry(new - 1), f"A2-all-f0-x{new}"] for new in range(10, 23)]
expect(r["opened"]["visible"] and r["opened"]["expanded"] == "true" and r["rows"] == expected, f"a click shows new lines 10-22 as old 9-21, in order: {r['opened']} {r['rows']}")
expect(r["ownSame"], "the diff's own row ids do not change when hidden lines show")
expect(not r["closed"]["visible"] and r["closed"]["hidden"], "a second click hides them")
expect(r["enter"]["visible"] and r["enter"]["focus"] and not r["space"]["visible"] and r["space"]["focus"], f"Enter and Space toggle, keeping focus: {r['enter']} {r['space']}")
expect(not r["below"]["hidden"] and r["below"]["note"], "lines below the last hunk with a note in them show at load, with the note")
expect(r["ribbonBefore"]["onRow"] and r["ribbonAfter"]["onRow"] and r["ribbonAfter"]["y"] > r["ribbonBefore"]["y"], f"the ribbon follows its rows when lines above them show: {r['ribbonBefore']} {r['ribbonAfter']}")
w = probe["widths"]
scrolling = {x["path"] for x in w if x["scrolls"]}
expect({"lib/alpha.py", "pkg/zeta.py", "catalogue.py"} <= scrolling, f"long lines scroll in the paired and single layouts: {scrolling}")
expect(all(x["full"] for x in w), f"every row spans its file box's scrollable width: {[x['path'] for x in w if not x['full']]}")
arrows = [int(re.search(r'id="A1-all" data-arrows="(\d+)"', d).group(1)) for d in (dom, original)]
expect(arrows[0] < arrows[1], f"the greedy file order shortens A1's move arrows: {arrows[0]}px vs {arrows[1]}px in git's order")
print(f"AntiqueSteps check ok (A1 move arrows {arrows[0]}px, {arrows[1]}px in git's order)")
PY
