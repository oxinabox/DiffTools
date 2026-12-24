# DiffTools

## BrightFlow

BrightFlow shows a code change as a commentable diff with notes on it: one change reviewed, or competing proposals compared.

![BrightFlow comparing two proposals](BrightFlow/docs/example-light.png)

- Subagents with different biases (simplicity, no guidance, long-term structure, copy what's shared) each build their fix for real in a scratch git worktree (`variant.sh`).
- `build.py` turns their real `git diff`s plus a `proposals.json` of summaries, risks and line notes into one self-contained HTML page (`page.html` is the template).
- The page has a bright, picture-book look: a cartoon blob per proposal, file diffs in floating boxes, and notes as speech bubbles.
- Code moved between files is detected automatically and drawn as a purple ribbon from where it was to where it goes.
- One proposal is one reviewed change: no tab row, and each note can carry a title and several paragraphs saying why.
- Published as a Claude artifact, every line has a **+** to comment on it, and agents can read those comments back later.

Agents start from [`BrightFlow/SKILL.md`](BrightFlow/SKILL.md). Run `BrightFlow/check.sh` to check it works.

## Diffagram

Diffagram draws what a refactor did to a set of things (tests, docs, features, modules, API calls) as three columns: REMOVED | BEFORE | AFTER.

![Diffagram example: removed, before and after columns](Diffagram/docs/example.png)

- `build.py` turns a small `spec.json` of boxes, groups, links and counts into one SVG, and a PNG through headless Chromium; Python standard library only, and the same spec always gives the same bytes.
- Before boxes are coloured by group, and arrows show where each went; the before column is ordered to keep arrow crossings few.
- A row of emoji at the bottom of each box marks which kinds of thing it covers, fully or in part; badges and column headings give counts.

Agents start from [`Diffagram/SKILL.md`](Diffagram/SKILL.md). Run `Diffagram/check.sh` to check it works. Example: [`Diffagram/example/example.svg`](Diffagram/example/example.svg).

## AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another.

![AntiqueSteps with file boxes side by side and a move ribbon between them](AntiqueSteps/docs/layout-example.png)

- A `stack.json` names each branch (a node), its parent nodes, and a state; `build.py` reads the commits and diffs from git and writes one self-contained HTML page (`page.html` is the skeleton; `css/` and `js/` hold its styles and script).
- The page is one self-contained HTML file with local fonts only, so it makes no network requests.
- The page has an old-library look by default (theme `library`): wood panelling, leather-bound books for the nodes in a stack diagram, brass fittings, and diffs on parchment. Other looks are one CSS file each in `AntiqueSteps/css/themes/` (eight ship: `library`, `brightflow`, `ocean`, `boardgames`, `chickens`, `nocturne`, `paperink` and `signal`): a picker in the header chooses, `"theme"` in `stack.json` sets the default, and every theme is checked for contrast and layout in light and dark. A theme's author follows "Themes: adding one" in [`AntiqueSteps/SKILL.md`](AntiqueSteps/SKILL.md); the token list is `AntiqueSteps/css/tokens.md`.
- The page shows one node at a time. Each node is a book in the stack diagram that carries its title, state, short hash and summary; pressing a book (a click, or Space or Enter) selects it, and the selected book is pulled out, ringed and bookmarked. Below the diagram are that node's own commits, each opening to its diff, and its whole diff against its parent branch (or the merge of its parents). Only the selected node is built into the page. `build.py --node ID` picks the node shown first (default: the first with a branch); the reader's choice survives republishing.
- A node with no branch yet is a pending step: it shows in the diagram as an outlined book that is not a button, with no code to review.
- Generated files, by `.gitattributes` `linguist-generated` or rules ported from GitHub Linguist (MIT, see `AntiqueSteps/LICENSE/linguist.md`), are folded behind a button and left out of move detection.
- In a changed line, the words that changed have a stronger tint and are underlined.
- Code is syntax highlighted at build with Pygments, whole files at a time, in muted inks that suit the parchment.
- Clicking a `@@` hunk header shows the unchanged lines git left out above it, read from the file text embedded in the page.
- Removed lines carry a − and a tint, added lines a + and another tint (red and green in the default theme), moved ones included; moved code gets a ⇢ and a ribbon that runs from the removed colour to the added one. The diff parser and move finder are in `shared/diff.js`, which BrightFlow uses too.
- File boxes float side by side in a wrapping row, each as wide as its 90th-percentile line (40 to 122 characters, plus the gutters) and growing to fill the row; the few longer lines scroll inside their own box, and the page never scrolls sideways. Narrow windows get one column. Files that code moves between are placed next to each other, heaviest pairs first, each pair starting a new row; a ribbon crosses the gap between boxes side by side, or runs down the left gutter when they are in different rows.
- Agent notes from a `notes.json` are pinned under their lines.
- A changed picture shows before and after, side by side, with its size in pixels and bytes.
- A node can carry a description in Markdown, with pictures from its branch; `AntiqueSteps/github/` makes a stack from a GitHub repo's open pull requests, each with its text (start from [its `SKILL.md`](AntiqueSteps/github/SKILL.md)).
- Comments are batched. Every code line has a **+** that opens the page's own composer; a comment is a draft (edited or deleted freely, counted in the header, the browser warns before leaving with any) until **Submit review** sends the whole batch to the artifact's database: the comment rows first, then a marker doc, so a batch that was cut off is never taken for a submitted one. The agent reads only submitted batches, by the steps in `AntiqueSteps/SKILL.md` (that procedure is the gate: the database does not hide drafts from the owner's agent). A comment is found again after new commits by its file, side and line text; one whose line is gone is listed in an "Outdated comments" box with the line as it was. Each comment carries its author's user id. The database calls are in one file, `js/db.js`, and are tested against a stub only.

Agents start from [`AntiqueSteps/SKILL.md`](AntiqueSteps/SKILL.md). Run `AntiqueSteps/check.sh` to check it works.

It needs git and [Poetry](https://python-poetry.org) 2, which manages its Python environment. To build a page:

```bash
cd AntiqueSteps
poetry install && poetry run python build.py stack.json index.html
```

How it is laid out:

- `build.py` assembles the page and runs the build; `stack.py` checks `stack.json`; `gitread.py` reads git; `syntax.py` highlights with Pygments; `layout.py` works out each file box's preferred width.
- `css/` holds the structural styles (tokens only) and `css/themes/` the looks; `modules.py` reads the files `build.py` joins. `js/` holds the page script as plain-script modules that `build.py` joins into one inline script, in the order listed there. `line.js`, `files.js` and `stack.js` are pure (words changed, hidden lines and file order, the diagram's layout and which node to show); `store.js` holds the view state; `db.js` (the one file that talks to the artifact database; functions only, tested against a stub), `render.js`, `diagram.js`, `ribbons.js`, `comments.js` and `ui.js` touch the page. `css/` is joined the same way.
- `shared/diff.js` (parse, find moves) is inlined into both BrightFlow's and AntiqueSteps' pages.

Tests, all run by `AntiqueSteps/check.sh` (the last part, with Chromium and git fixtures, only there):

```bash
node --test 'AntiqueSteps/tests/*.test.js' 'shared/*.test.js'     # parse, moves, words, hidden lines, file order, diagram layout, which node shows first
cd AntiqueSteps && poetry install && poetry run pytest            # stack checks, page assembly, file box widths, theme files, no network, linguist, syntax
```
