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
