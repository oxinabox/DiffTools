# AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another. A `stack.json` names the branches, `build.py` reads the commits and diffs from git, and one self-contained page in an old-library style shows the stack and each branch's changes.

![AntiqueSteps stack diagram](docs/stack.png)

*The example stack from `example/`: leather-bound books for the branches, a tick box on each card, and dashed books for steps with no branch yet.*

![AntiqueSteps notes pinned to a diff](docs/notes.png)

*A ticked branch shows its commits and its whole diff against its parent; an agent note from `notes.json` hangs under its line.*

![AntiqueSteps moved code](docs/moves.png)

*Code that moved between files is marked with a ⇢ and a ribbon from where it was to where it went.*

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
