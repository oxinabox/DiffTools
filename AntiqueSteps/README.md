# AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another. A `stack.json` names the branches, `build.py` reads the commits and diffs from git, and one self-contained page in an old-library style shows the stack and one branch's changes at a time.

![AntiqueSteps with file boxes side by side](docs/layout-example.png)

*The example stack from `example/` at 1366px: a note pinned under its line, and two file boxes side by side with a ribbon for the code that moved from one to the other.*

![AntiqueSteps moves fixture at 1366px](docs/layout-moves-1366.png)

*The moves fixture at 1366px: three files merge their code into a fourth, and the ribbons run between the boxes and never cover code.*

![AntiqueSteps moves fixture at 900px](docs/layout-moves-900.png)

*The same page at 900px: the boxes fall back to one column and the ribbons run down the left edge.*

## Descriptions and GitHub pull requests

A node can have a description in Markdown, shown above its verdict and commits. [`github/SKILL.md`](github/SKILL.md) makes a stack from a repo's open pull requests, one book per PR, with the PR's text as its description.

![A pull request's description at the top of its node, with a picture and a fold-out](docs/description.png)

*A pull request of this repo: its text, a picture from its branch, a link and a fold-out.*

A changed picture shows before and after, in the node's whole diff and in each commit's; a press shows it at full size.

![A changed plot in its file box, Before and After side by side with their sizes](docs/picture-changed.png)

*A changed picture (the example's `pictures-stack.json`).*

## Comments

Every code line has a **+** that opens the page's own composer. A comment stays a draft (dashed card, "Draft" badge) until **Submit review** sends the whole batch to the artifact's database; the agent reads only submitted batches (`SKILL.md`, section 3).

![A draft and a submitted comment under their lines, in the Library theme](docs/comments-draft-submitted.png)

*In the Library theme: a draft on a removed line, and under the next lines a submitted comment (read-only, with its author).*

![The composer under a line, with a draft above it](docs/comments-composer.png)

*A draft on an added line, and the composer open with text typed but not saved (kept across a republish).*

![The outdated comments box in the Ocean theme](docs/comments-outdated-ocean.png)

*In the Ocean theme, dark: a comment whose line changed or is gone after new commits is listed with the line as it was, never dropped.*

## Verdicts

Each node gets the reviewer's verdict: under the node's heading, a labelled group of three buttons (**Approve**, **Changes**, **Comment**) and a **Blocking** box (for changes and comment; never for an approval). Like a comment it is a draft until **Submit review**, which writes it with the batch (a batch may hold only verdicts), before the batch's marker, so the agent acts on it only once the batch is submitted. Each verdict records the tips of its branch and of every ancestor when it was set.

A book is coloured **only by the reviewer's verdict**: no verdict, or only a comment, is neutral, whatever the agent's `state` says (that is shown as plain text, "agent says: ..."). A verdict is a wax seal on the foot of its book with the verdict written inside it; a blocking one has a double ring.

When new commits move a branch the verdict is **not dropped**: it stays, dimmed, with a dashed ring, the word "stale" and a label "stale: set at abc123, now def456" (the branch that moved is named when it is an ancestor, or gone). **Confirm again** makes it a new draft on the current tips. An agent treats a stale approval as no approval (`SKILL.md`, section 3).

![Library theme: seals for an approval, a change, a blocking comment and a stale approval; the panel of the stale one](docs/verdict-library.png)

*Library, light: the four seals (approved, changes, comment and blocking, approved and stale), and the panel of the stale node with Confirm again.*

![Nocturne theme, dark: a draft verdict, with Discard draft](docs/verdict-nocturne-dark.png)

*Nocturne, dark: the reviewer's own draft ("Changes") on A2; Discard draft goes back to the last submitted verdict.*

![Library theme at 360px: the verdict panel of a blocking comment](docs/verdict-360.png)

*At 360px the buttons and the Blocking box wrap inside the panel.*

## Themes

The page has eight looks, each one CSS file in `css/themes/`. A picker in the header chooses (next to it, a System / Light / Dark toggle forces the colour scheme or leaves it to the OS; see below), and `"theme"` in `stack.json` sets the default (`library`). Below, the example stack in each, at 1366px, light; `docs/theme-<id>-light-dark.png` holds a light and dark sheet of each. `SKILL.md` explains how to add one.

The shaped nodes of `chickens` (eggs) and `boardgames` (tickets with a side strip) have less room for text than a plain box, so they show a summary of at most 1 line (`chickens`, none on a book with a verdict seal) and 3 lines (`boardgames`, 1 with a seal), and `chickens` cuts the state to two lines. The whole title and summary are in the node's tooltip (its `title` attribute); a node with a branch also shows them, and its state, in its panel below.

![Library (default) theme](docs/theme-library.png)

*Library (default): wood panelling, leather books on a shelf, brass fittings, parchment.*

![BrightFlow theme](docs/theme-brightflow.png)

*BrightFlow: a bright picture book: candy colours, thick outlines, cartoon blob books.*

![Ocean theme](docs/theme-ocean.png)

*Ocean: scale-wave water, shell-shaped books, rope borders, thought-bubble notes.*

![Board Games theme](docs/theme-boardgames.png)

*Board Games: a Eurogame route map: destination tickets with a train of cars and a state cube, coloured train-car routes, a score track, and a pawn and research station on the chosen ticket.*

![Board Games theme, a ticket chosen](docs/theme-boardgames-selected.png)

![Chickens theme](docs/theme-chickens.png)

*Chickens: every step is a speckled egg (mint, brown or cream by state; only a pending step is a dashed ghost egg). The chosen egg is hatched: its top split off along a jagged edge and lifted aside, a chick with small wings looking out (the rock-and-pop animation is off under reduced motion; the broken egg stays).*

![Chickens theme, an egg hatched](docs/theme-chickens-selected.png)

![Nocturne theme](docs/theme-nocturne.png)

*Nocturne: calm and low-glare for night: charcoal and periwinkle, faint stars, a crescent moon.*

![Paper and Ink theme](docs/theme-paperink.png)

*Paper and Ink: plain paper and black ink, hairline rules, one blue pen.*

![Signal theme](docs/theme-signal.png)

*Signal: high contrast and colour-blind safe: added blue, removed orange and hatched, big signs.*

## Light, dark or the system's choice

Beside the theme picker is a three-way toggle: System (the default) is whatever the page had when you last left System (at first, when it loaded): the OS preference, or the colour scheme its host forced. Light and Dark force that colour scheme in every theme. The choice is kept like the theme and the chosen branch; it changes only the colours, never the theme.

![Library theme, System, Light and Dark pressed in turn, on a dark OS](docs/scheme-library.png)

![Ocean theme, System, Light and Dark pressed in turn, on a dark OS](docs/scheme-ocean.png)

*Library and Ocean on a computer set to dark: System is dark, Light forces light, Dark forces dark (the pressed button has a check mark and is underlined).*

## Running it

It needs git and [Poetry](https://python-poetry.org) 2, which manages the Python environment (`pyproject.toml`, `poetry.lock`). From this folder:

```bash
poetry install && poetry run python build.py stack.json index.html
poetry install && poetry run pytest    # the Python tests
```

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
