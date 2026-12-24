---
name: brightflow
description: Use when a user wants a code change shown as a commentable diff with notes on it — either one change reviewed and annotated ("show me this diff with your comments on it"), or several competing proposals compared side by side ("have agents propose different fixes and show me the diffs"). Proposals are built for real in their own git worktrees, then shown as a playful diff browser artifact with notes and ribbons for moved code.
---

# BrightFlow

One or more versions of a change, shown in one page the user can browse and comment on.

One proposal is a reviewed change: the page drops the tab row, since there is nothing to choose between, and shows that diff with your notes on it. Skip step 1 and write the `proposals.json` yourself. Several proposals are competing fixes, each built for real first.

Everything is in this folder; paths below are relative to it. Needs `git` and `python3`; `node` only for `check.sh`. It reads `../shared/diff.js` (the diff parser and move finder, also AntiqueSteps'), so keep the folders together. Publishing needs the claude-artifacts tools (`publish_files`, `declare_capabilities`, `read_comments`).

| File | Use |
|---|---|
| `prompts.md` | the subagent brief and bias lines |
| `variant.sh` | `new` / `diff` / `drop` a proposal's worktree |
| `build.py` + `page.html` | `proposals.json` and diffs into one HTML page |
| `example/` | made-up `proposals.json` (two proposals, one with a move) and `review.json` (one reviewed change) |
| `check.sh` | builds the example; run after changing `page.html`, `build.py` or `../shared/diff.js` |

## 1. Get the proposals

- Spawn one subagent per proposal, in parallel, using the brief and a bias line from `prompts.md`. Give them absolute paths to `variant.sh`.
- Each builds its fix in its own worktree, never the main checkout, and writes its diff:
  ```bash
  variant.sh new  REPO  SCRATCH/wt-ID
  # ...edit in SCRATCH/wt-ID only; no commits...
  variant.sh diff SCRATCH/wt-ID  SCRATCH/ID.diff  [SUBDIR]
  ```
- Ask each for a short report: the change, files touched, downsides, what it did not check, and 2–4 line notes as `file path | exact text the line contains | note`, with paths matching the diff.
- Spot-check claims that the recommendation depends on before showing them.

## 2. Build the page

Write `proposals.json` next to the diffs (`example/proposals.json` is a full one):

```json
{"page": {"title": "Foo fixes", "heading": "Three ways to fix foo", "intro": "Pick one and click <b>+</b> on a line to comment."},
 "proposals": [{"id": "simple", "name": "Snip", "role": "Favours simplicity", "col": "#ff5d5d", "face": "smile",
   "title": "Delete the script", "says": ["..."], "risks": ["..."],
   "notes": [["scripts/foo.jl", "include(", "Why this line matters."]], "diff": "simple.diff"}]}
```

- `id`: ASCII letters, digits and hyphens. It is the tab's `#hash` and prefixes each line's element id.
- `face`: one of `smile`, `ooh`, `grin`, `wink`.
- `says`/`risks` are trusted HTML you write. `notes` are plain text, attached after the first line containing the text.
- A note is `[file, text the line contains, note]`, with an optional fourth entry: a title, which heads the note in place of the proposer's name. The note itself is a string, or a list of strings shown as paragraphs. Reviewing one change, the title is what the note is about ("Does it need to exist?") and the paragraphs are the reasoning; `example/review.json` is a full one.

Then run `python3 build.py proposals.json index.html`.

- Moved code is detected automatically: a block of 5+ deleted lines that another file adds in the same order, small edits allowed (only the lines that are exactly the same are marked). A block indented by the same amount as a whole counts too, and its tags say so. The two files sit side by side with a ribbon between them.
- A pure copy adds lines but deletes none, so it gets no ribbon. Say where it was copied from in a note.

## 3. Publish and read back

- Publish `index.html` as an artifact, then declare `{"comments": {"composer_only": true}}`. The **+** on each line opens the shell's comment box, anchored to that line.
- Read the user's comments later with the artifact comment tools (`read_comments`).
- To change a proposal, rerun `variant.sh diff`, rebuild, and republish the same artifact. Unchanged diffs keep their line ids, so comments stay anchored.
- Drop the worktrees (`variant.sh drop`) once the user picks one.
