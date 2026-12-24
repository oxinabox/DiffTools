# BrightFlow

BrightFlow lets agents compare competing proposals for one code change. Each proposal is built for real in its own git worktree, then shown on one picture-book page with notes and ribbons for moved code.

![BrightFlow comparing two proposals](docs/example-light.png)

*The example page from `example/`: two proposals as tabs, with the diff of each proposal in floating boxes.*

![BrightFlow notes and moved code](docs/example-notes.png)

*The move proposal's diffs, with a speech-bubble note and the lines marked as moved.*

![BrightFlow arrow for code that moved between files](docs/example-moves.png)

*The arrow for code that moved between files, running from the removed lines to the added ones.*

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
