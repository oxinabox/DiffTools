"""Syntax highlighting at build time with Pygments, which comes from the Poetry environment (pyproject.toml)."""

import sys
from pathlib import Path

try:
    import pygments.lexers
    import pygments.util
    from pygments.lexer import inherit
    from pygments.token import Comment, Keyword, Token
except ImportError as error:  # never a page without colours that nobody noticed
    sys.exit(f"build.py: Pygments cannot be imported ({error}). In {Path(__file__).resolve().parent} run: "
             "poetry install && poetry run python build.py STACK.json OUT.html")


class DyadLexer(pygments.lexers.ModelicaLexer):
    """Modelica, plus Dyad's # comments and the Dyad keywords Modelica lacks."""
    tokens = {"whitespace": [(r"#[^\n]*", Comment.Single), inherit],
              "root": [(r"(analysis|case|component|enum|metadata|potential|relations|structural|switch|variable)\b", Keyword.Reserved),
                       inherit]}


# Pygments token types, most specific first, and the page's class letter for each; other tokens are plain.
SYNTAX = [(Token.Comment, "c"), (Token.Literal.String, "s"), (Token.Literal.Number, "n"), (Token.Keyword.Constant, "n"),
          (Token.Name.Constant, "n"), (Token.Keyword.Type, "b"), (Token.Keyword, "k"), (Token.Name.Builtin, "b"),
          (Token.Name.Class, "b"), (Token.Name.Attribute, "b"), (Token.Name.Tag, "k"), (Token.Name.Function, "f"),
          (Token.Name.Decorator, "f")]


def highlight(path, text):
    """The file's syntax classes, a line per line: runs of a class letter ('.' for plain) and a length in UTF-16 units,
    as the page counts. The whole file is lexed, so strings and comments over several lines are right. '' when the
    language is unknown."""
    try:
        lexer = (DyadLexer if path.endswith(".dyad") else pygments.lexers.get_lexer_for_filename(path).__class__)(
            stripnl=False, ensurenl=False)
    except pygments.util.ClassNotFound:
        return ""
    if isinstance(lexer, pygments.lexers.TextLexer):
        return ""
    try:
        tokens = list(lexer.get_tokens(text.replace("\r", " ")))  # Pygments makes a lone CR a line break, which moves the colours of all lines after it
    except Exception as error:  # a lexer bug costs this file its colours, not the build
        print(f"build.py: {path} is shown plain, as its lexer failed: {error!r}", file=sys.stderr)
        return ""
    lines, runs = [], []
    for token, value in tokens:
        letter = next((letter for kind, letter in SYNTAX if token in kind), ".")
        for i, part in enumerate(value.split("\n")):
            if i:
                lines.append("".join(f"{letter}{n}" for letter, n in runs))
                runs = []
            n = len(part.encode("utf-16-le")) // 2
            if n and runs and runs[-1][0] == letter:
                runs[-1][1] += n
            elif n:
                runs.append([letter, n])
    return "\n".join(lines + ["".join(f"{letter}{n}" for letter, n in runs)])
