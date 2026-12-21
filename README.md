# DiffTools

## BrightFlow

BrightFlow lets agents compare competing proposals for one code change.

- Subagents with different biases (simplicity, no guidance, long-term structure, copy what's shared) each build their fix for real in a scratch git worktree (`variant.sh`).
- `build.py` turns their real `git diff`s plus a `proposals.json` of summaries, risks and line notes into one self-contained HTML page (`page.html` is the template).
- The page has a bright, picture-book look: a cartoon blob per proposal, file diffs in floating boxes, and notes as speech bubbles.
- Code moved between files is detected automatically and drawn as a purple ribbon from where it was to where it goes.
- Published as a Claude artifact, every line has a **+** to comment on it, and agents can read those comments back later.

Agents start from [`BrightFlow/SKILL.md`](BrightFlow/SKILL.md). Run `BrightFlow/check.sh` to check it works.
