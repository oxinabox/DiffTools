# Subagent briefs

Give every proposer the same brief, with one bias line swapped in. Run them in parallel; they only build in their own worktrees, so they cannot clash.

## Brief

```
In REPO, PROBLEM (file, line, what is wrong, and the rule it breaks).

BIAS LINE

Read the files involved, everything that uses what they share, and the repo's agent guidance (AGENTS.md / CLAUDE.md) for conventions.

Build your fix in a scratch git worktree, never the main checkout:
  BRIGHTFLOW/variant.sh new REPO SCRATCH/wt-ID
Edit only there. Don't commit; don't run long test suites. Then:
  BRIGHTFLOW/variant.sh diff SCRATCH/wt-ID SCRATCH/ID.diff [SUBDIR]

Report in under 300 words:
- the change and every file it touches
- line counts
- downsides
- what you did not check
- 2–4 line notes, each as: file path | exact text the line contains | note
  (paths as they appear in the diff)
```

## Bias lines

- **Simplicity:** "Strongly favour simplicity: the smallest change that fully fixes it, with the least new code and fewest files touched, and no new abstractions. Deleting beats moving if it works."
- **Unguided:** no bias line. This shows where a normal agent lands.
- **Long-term structure:** "Prioritise long-term structure over diff size: where should the shared code really live, given everything that needs it? Account for its dependencies and what the move does to them."
- **Replicate:** "Copy, verbatim, only what the changed side needs, plus what that calls transitively, and leave the other side untouched. Say where the copies go and why."
- **Challenge the premise** (wildcard): "Ask whether the thing being fixed should exist in its current form at all, and propose what it should be instead."

Before writing a proposal up as a page, describe it to the user and check claims it depends on yourself: subagent reports come back confident whether or not they are right.
