# AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another. A `stack.json` names the branches, `build.py` reads the commits and diffs from git, and one self-contained page in an old-library style shows the stack and one branch's changes at a time.

![AntiqueSteps with file boxes side by side](docs/layout-example.png)

*The example stack from `example/` at 1366px: a note pinned under its line, and two file boxes side by side with a ribbon for the code that moved from one to the other.*

![AntiqueSteps moves fixture at 1366px](docs/layout-moves-1366.png)

*The moves fixture at 1366px: three files merge their code into a fourth, and the ribbons run between the boxes and never cover code.*

![AntiqueSteps moves fixture at 900px](docs/layout-moves-900.png)

*The same page at 900px: the boxes fall back to one column and the ribbons run down the left edge.*

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
