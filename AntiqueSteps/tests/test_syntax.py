import syntax


# A lexer that raises leaves that one file plain, with a warning naming it, rather than stopping the build.
def test_file_is_plain_and_named_on_stderr(monkeypatch, capsys):
    def broken(self, text):
        raise ValueError("kryptonite")
    monkeypatch.setattr(syntax.DyadLexer, "get_tokens_unprocessed", broken)
    assert syntax.highlight("glow.dyad", "component Glow\n") == ""
    assert "glow.dyad" in capsys.readouterr().err
