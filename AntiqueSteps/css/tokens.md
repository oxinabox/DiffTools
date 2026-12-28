# Theme tokens

The one list of what every theme file (`css/themes/<id>.css`) must declare, in `:root[data-look="<id>"]{...}`.
`tests/test_themes.py` reads the table below, so a token is added or dropped here and nowhere else; `SKILL.md` has the guide.

- **colour**: written `light-dark(#rrggbb, #rrggbb)` (light scheme, dark scheme), six hex digits each, so the contrast tests can read it.
- **any**: any CSS value of the kind named; it may use `light-dark()`, gradients, other tokens (`var(--ink)`) and the theme's own `--helpers`.

A structural file (`base.css`, `diagram.css`, `review.css`, `comments.css`) paints only with these tokens and holds no colour, shadow, radius or font of its own. The one exception is the grey squares behind a changed picture (`review.css`), which are the same in every theme.

| token | kind | what it paints |
|---|---|---|
| `--font-text` | any | font family of the page's text, buttons and book labels |
| `--font-head` | any | font family of headings (h1, h2, h3) and the book ids |
| `--font-code` | any | font family of code, line numbers, file names and the small labels |
| `--page-bg` | any | `background` of the page: a colour, or gradients and patterns (the first layer may say `fixed`) |
| `--page-ink` | colour | text on the page: the title, the footer's tip |
| `--page-ink-soft` | colour | quieter text on the page: the intro, the footer, the picker's label |
| `--page-accent` | colour | the small heading above the title |
| `--panel-bg` | any | `background` of the panels (the diagram's, each node's) |
| `--border` | any | `border` of panels, file boxes, notes and the lines between commits, e.g. `1px solid light-dark(#ccc, #444)` |
| `--radius` | any | corner radius of panels, file boxes and buttons |
| `--panel-shadow` | any | `box-shadow` of panels |
| `--file-shadow` | any | `box-shadow` of a file's box |
| `--note-shadow` | any | `box-shadow` of an agent's note |
| `--surface` | colour | the file boxes' body and the code rows between changes: code text sits on it |
| `--surface-alt` | colour | file names, hunk headers, notes, pending books: a second paper |
| `--ink` | colour | text on a panel and on a file box, and code |
| `--ink-soft` | colour | quieter text: line numbers, hunk headers, times, the lines and arrows of the diagram, the moved-code bar and ribbons |
| `--focus` | colour | the keyboard focus ring |
| `--focus-halo` | colour | a ring around the focus ring, so it shows on any colour |
| `--add-bg` | colour | an added line, and the destination end of a move ribbon |
| `--del-bg` | colour | a removed line, and the source end of a move ribbon |
| `--add-word` | colour | the changed words of an added line |
| `--del-word` | colour | the changed words of a removed line |
| `--syn-k` | colour | syntax: keywords |
| `--syn-s` | colour | syntax: strings |
| `--syn-c` | colour | syntax: comments |
| `--syn-n` | colour | syntax: numbers and constants |
| `--syn-b` | colour | syntax: types and builtins |
| `--syn-f` | colour | syntax: functions and macros |
| `--book-ink` | colour | text on a book of the diagram |
| `--book-bg-ok` | colour | a book whose tone is ok |
| `--book-bg-warn` | colour | a book whose tone is warn |
| `--book-bg-idle` | colour | a book with any other tone |
| `--book-deco` | any | `background` layers painted over a book's colour: gradients, patterns, or `none` |
| `--book-border` | any | `border` of a book |
| `--book-radius` | any | corner radius of a book |
| `--book-shadow` | any | `box-shadow` of a book (never plain `none`: write `0 0 #0000`, since the focus halo is added after it in a list) |
| `--book-hover-shadow` | any | `box-shadow` of a book under the pointer (never plain `none`) |
| `--book-sel-shadow` | any | `box-shadow` of the chosen book; with the lift it must make the chosen book stand out (never plain `none`) |
| `--stand-top` | colour | the top of the bar a book stands on (the diagram's svg) |
| `--stand-bottom` | colour | the bottom of that bar |
| `--plate-edge` | colour | the base plate's outline and ends (the diagram's svg) |
| `--plate-shine` | colour | the plate's highlight |
| `--plate-body` | colour | the plate's main colour |
| `--plate-ink` | colour | the plate's text |
| `--node-border` | any | `border` of the shown node's panel |
| `--node-shadow` | any | `box-shadow` of the shown node's panel |
| `--node-head-bg` | any | `background` of the node's heading band |
| `--node-head-ink` | colour | text of the heading band |
| `--node-head-ink-soft` | colour | quieter text of the heading band |
| `--chip-bg` | colour | small labels: the node's id, "modified", "generated", "lines move to"; the pressed button of the colour-scheme toggle |
| `--chip-ink` | colour | text on a small label, and on the pressed button of the colour-scheme toggle |
| `--chip-radius` | any | corner radius of a small label |
| `--button-bg` | any | `background` of the + and "Show generated diff" buttons, and of the colour-scheme toggle's buttons |
| `--button-ink` | colour | text of those buttons |
| `--button-border` | any | `border` of those buttons |
| `--seal-radius` | any | corner radius of a verdict's seal on a book (a circle is `50%`; a theme may shape it: an egg, a tile) |
