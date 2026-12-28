import contextlib
import io
import unittest
from unittest import mock

import syntax


class RaisingLexer(unittest.TestCase):
    # A lexer that raises leaves that one file plain, with a warning naming it, rather than stopping the build.
    def test_file_is_plain_and_named_on_stderr(self):
        def broken(self, text):
            raise ValueError("kryptonite")
        with mock.patch.object(syntax.DyadLexer, "get_tokens_unprocessed", broken), contextlib.redirect_stderr(io.StringIO()) as err:
            runs = syntax.highlight("glow.dyad", "component Glow\n")
        self.assertEqual(runs, "")
        self.assertIn("glow.dyad", err.getvalue())


if __name__ == "__main__":
    unittest.main()
