# AntiqueSteps

AntiqueSteps lets people and agents review a stack of git branches, where each branch builds on another. A `stack.json` names the branches, `build.py` reads the commits and diffs from git, and one self-contained page in an old-library style shows the stack and one branch's changes at a time.

![AntiqueSteps with file boxes side by side](docs/layout-example.png)

*The example stack from `example/` at 1366px: a note pinned under its line, and two file boxes side by side with a ribbon for the code that moved from one to the other.*

![AntiqueSteps moves fixture at 1366px](docs/layout-moves-1366.png)

*The moves fixture at 1366px: three files merge their code into a fourth, and the ribbons run between the boxes and never cover code.*

![AntiqueSteps moves fixture at 900px](docs/layout-moves-900.png)

*The same page at 900px: the boxes fall back to one column and the ribbons run down the left edge.*

## Comments

Every code line has a **+**, left of its number, that opens the page's own composer. **Comment on node**, **Comment on file** and **Comment on commit**, in the headings, do the same for the whole thing. A comment stays a draft (dashed card, "Draft" badge) until **Submit review** sends the whole batch to the artifact's database; the agent reads only submitted batches (`SKILL.md`, section 3). The count and the button are in a bar at the bottom of the window, always in sight.

![The bar at the bottom of the window, with two comments and a verdict to submit, in the Library theme](docs/submit-bar.png)

*Library, light: what is not submitted yet, and Submit review. With nothing to submit the bar is smaller and the button is off.*

![The + left of a line's number, in the Nocturne theme](docs/line-plus-dark.png)

*Nocturne, dark: the pointer is on line 1, so its + shows. It stays there when a long line is scrolled sideways.*

![A draft and a submitted comment under their lines, in the Library theme](docs/comments-draft-submitted.png)

*In the Library theme: a draft on a removed line, and under the next lines a submitted comment (read-only, with its author).*

![The composer under a line, with a draft above it](docs/comments-composer.png)

*A draft on an added line, and the composer open with text typed but not saved (kept across a republish).*

![The outdated comments box in the Ocean theme](docs/comments-outdated-ocean.png)

*In the Ocean theme, dark: a comment whose line changed or is gone after new commits is listed with the line as it was, never dropped.*

![Comments on a whole node, on a commit and on a file in that commit, each under its heading, in the Library theme](docs/comments-wide.png)

*In the Library theme: comments on the whole node, on a commit, and on a file in that commit.*

![A whole file's comment under the file's header, in the node's diff](docs/comments-wide-file.png)

![The box of drafts on a branch that left the stack, in the Nocturne theme](docs/comments-gone.png)

*In the Nocturne theme, dark: drafts on a branch that is not in the stack any more are listed above the node; Submit review sends them too. Submitted comments on it are in the same box, folded.*

![A verdict draft that is dated before the submitted verdict says so, and offers Discard](docs/old-drafts.png)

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

## Read marks

For your own bookkeeping: every file of a node's whole diff has a **Viewed** box in its header, and the node has a **Mark as read** button under its title. Under every book, and beside the button, the page counts "2 of 7 files viewed" (generated files are folded, so they have no box and are not counted). The two are separate: marking a node ticks no file, and ticking every file does not mark the node.

A mark is saved at once and is private to you: it is never part of **Submit review**, other reviewers do not see it, and the agent is told not to read it. It holds for what you saw. When a file's diff changes, its box shows a dash and "Changed since viewed" and it no longer counts; when the node or a branch below it moves, the button says "Changed since you read it (A1)". One click marks it again as it is now, the next takes the mark off. A renamed file counts as not viewed under its new name.

If the marks cannot be read, or the page cannot tell who you are, or you may only view the review, the boxes and the button are off and a note says why; the page never shows a file as not viewed because it could not ask.

![Library theme: progress under every book, and the heading of a node that changed since it was read](docs/marks-library.png)

![Library theme: a viewed file, one changed since it was viewed, and one not viewed](docs/marks-files.png)

![Nocturne theme, dark: the same stack](docs/marks-nocturne-dark.png)

![Library theme at 360px: the heading of a node](docs/marks-360.png)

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

Agents start from [`SKILL.md`](SKILL.md). Run `check.sh` to check it works.
