# AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another. A `stack.json` names the branches, `build.py` reads the commits and diffs from git, and one self-contained page in an old-library style shows the stack and one branch's changes at a time.

![AntiqueSteps stack diagram with one node selected](docs/select-stack.png)

*The example stack from `example/`: each branch is a leather-bound book carrying its title, state and summary; the selected book (A2) is pulled out and ringed, and dashed books are steps with no branch yet.*

![AntiqueSteps notes pinned to a diff](docs/select-notes.png)

*The selected branch shows its commits and its whole diff against its parent; an agent note from `notes.json` hangs under its line.*

![AntiqueSteps moved code](docs/select-moves.png)

*Code that moved between files is marked with a ⇢ and a ribbon from where it was to where it went.*

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
