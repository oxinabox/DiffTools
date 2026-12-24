const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("../AntiqueSteps/tests/load.js");
const { parse, noRows, modeToo, findMoves } = load(["parse", "noRows", "modeToo", "findMoves"], "shared/diff.js");

const rows = f => f.rows.map(r => [r.k, r.t, r.o, r.n]);

test("parse: skips the file headers, numbers rows from the hunk header, tags new and deleted files", () => {
  const files = parse([
    "diff --git a/a.txt b/a.txt", "index 1..2 100644", "--- a/a.txt", "+++ b/a.txt", "@@ -3,2 +3,2 @@ fn",
    " keep", "-old", "+new", "diff --git a/n.txt b/n.txt", "new file mode 100644", "index 0..3", "--- /dev/null", "+++ b/n.txt",
    "@@ -0,0 +1 @@", "+hello", "diff --git a/d.txt b/d.txt", "deleted file mode 100644", "@@ -1 +0,0 @@", "-bye"].join("\n"));
  assert.deepEqual(files.map(f => [f.path, f.tag]), [["a.txt", "edit"], ["n.txt", "new"], ["d.txt", "deleted"]]);
  assert.deepEqual(rows(files[0]), [["h", "@@ -3,2 +3,2 @@ fn", undefined, undefined], [" ", "keep", 3, 3], ["-", "old", 4, undefined], ["+", "new", undefined, 4]]);
  assert.deepEqual(rows(files[1]).slice(1), [["+", "hello", undefined, 1]]);
  assert.deepEqual(rows(files[2]).slice(1), [["-", "bye", 1, undefined]]);
});

test("parse: content lines that look like file headers ('-- note' removed, '++x' added) are rows, and numbering stays right", () => {
  const [f] = parse(["diff --git a/q.sql b/q.sql", "index 1..2 100644", "--- a/q.sql", "+++ b/q.sql", "@@ -1,3 +1,3 @@",
    " a", "--- note", "+++x", " b"].join("\n"));
  assert.deepEqual(rows(f).slice(1), [[" ", "a", 1, 1], ["-", "-- note", 2, undefined], ["+", "++x", undefined, 2], [" ", "b", 3, 3]]);
});

test("parse: a rename with no hunk is one file with no rows", () => {
  const files = parse("diff --git a/old.txt b/new.txt\nsimilarity index 100%\nrename from old.txt\nrename to new.txt\n");
  assert.deepEqual(files.map(f => [f.path, f.tag, f.rows.length]), [["new.txt", "edit", 0]]);
});

test("parse: a binary file has no rows and says so; a line of text that reads the same is a row", () => {
  const files = parse("diff --git a/p.png b/p.png\nindex 1..2 100644\nBinary files a/p.png and b/p.png differ\ndiff --git a/t b/t\n@@ -0,0 +1 @@\n+Binary files a and b differ\n");
  assert.deepEqual(files.map(f => [f.path, !!f.binary, f.rows.length]), [["p.png", true, 0], ["t", false, 2]]);
});

test("parse: `git diff --binary` has a patch in letters for a binary file, which is not rows; a line of text that reads the same is", () => {
  const files = parse(String.raw`diff --git a/added.bin b/added.bin
new file mode 100644
index 0000000000000000000000000000000000000000..5b241867a13f12ff9b02a463c1965d3d045356a0
GIT binary patch
literal 9
QcmYe#$uDQfOD*RD01&zZ4gdfE

literal 0
HcmV?d00001

diff --git a/changed.bin b/changed.bin
index cb4fa590cbc5ecb730d34c122d2561a9172bd8ed..eeb8064d702030aaa20cac4a7db822ca9448850a 100644
GIT binary patch
literal 20
bcmYe#$uDQfE~+dj$<NCyNmVE*&*uUFQho=Q

literal 20
bcmYe#$uDQfE~+dj$<NCyNma<tOXUIpQacBK

diff --git a/deleted.bin b/deleted.bin
deleted file mode 100644
index 7fed15488562aa2edca43ff3f13b525a9aaadf3d..0000000000000000000000000000000000000000
GIT binary patch
literal 0
HcmV?d00001

literal 10
RcmYe#$uDO}&(BNc0ss_p18o2R

diff --git a/text b/text
index 5626abf..bf86697 100644
--- a/text
+++ b/text
@@ -1 +1,2 @@
-one
+GIT binary patch
+literal 3
`);
  assert.deepEqual(files.map(f => [f.path, f.tag, !!f.binary, f.rows.length]), [["added.bin", "new", true, 0], ["changed.bin", "edit", true, 0], ["deleted.bin", "deleted", true, 0], ["text", "edit", false, 4]]);
});

test("noRows: a file without rows says what happened to it", () => {
  const says = (...lines) => { const [f] = parse(["diff --git a/old b/new", ...lines].join("\n")); assert.equal(f.rows.length, 0); return noRows(f); };
  const renamed = ["similarity index 100%", "rename from old", "rename to new"], mode = ["old mode 100644", "new mode 100755"];
  assert.equal(says("index 1..2 100644", "Binary files a/old and b/new differ"), "This is a binary file, so its content is not shown.");
  assert.equal(says(...renamed), "Renamed from old, content unchanged.");
  assert.equal(says("similarity index 100%", "copy from old", "copy to new"), "Copied from old, content unchanged.");
  assert.equal(says(...mode), "Mode changed from 100644 to 100755, content unchanged.");
  assert.equal(says(...mode, ...renamed), "Renamed from old, mode changed from 100644 to 100755, content unchanged.");
  assert.equal(says("new file mode 100644", "index 0000000..e69de29"), "This file is empty.");
  assert.equal(says("deleted file mode 100644", "index e69de29..0000000"), "This file was empty.");
  assert.equal(says(), "No changed lines.");
});

test("parse: a CR in a line starts no file", () => {
  const line = "glow\rdiff --git a/real.png b/real.png\rBinary files /dev/null and b/real.png differ";
  const files = parse(["diff --git a/f b/f", "@@ -0,0 +1 @@", `+${line}`].join("\n"));
  assert.deepEqual(files.map(f => [f.path, f.rows.at(-1).t]), [["f", line]]);
});

test("modeToo: a file whose content and mode changed says the mode for its header, one that noRows speaks for does not", () => {
  const says = (...lines) => modeToo(parse(["diff --git a/f b/f", ...lines].join("\n"))[0]), mode = ["old mode 100644", "new mode 100755"];
  assert.equal(says(...mode, "index 1..2", "@@ -1 +1 @@", "-a", "+b"), "mode changed from 100644 to 100755");
  assert.equal(says(...mode, "index 1..2", "Binary files a/f and b/f differ"), "mode changed from 100644 to 100755");
  assert.equal(says(...mode), "");
  assert.equal(says("index 1..2 100644", "@@ -1 +1 @@", "-a", "+b"), "");
});

test("parse: a '\\ No newline at end of file' marker is not a row", () => {
  const [f] = parse("diff --git a/a b/a\n@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+y\n\\ No newline at end of file\n");
  assert.deepEqual(rows(f).map(r => r[1]), ["@@ -1 +1 @@", "x", "y"]);
});

test("findMoves: BrightFlow's example diff holds one 12-line move (its 13th removed line is not re-added)", () => {
  const diff = fs.readFileSync(path.join(__dirname, "..", "BrightFlow", "example", "move.diff"), "utf8");
  const moves = findMoves(parse(diff));
  assert.equal(moves.length, 1);
  assert.equal(moves[0].len, 12);
  assert.equal(moves[0].dest, "src/fixtures.jl");
});

const moveDiff = (n = 6, to = "b.txt") => {
  const lines = Array.from({ length: n }, (_, i) => `a line of text number ${i}`);
  return `diff --git a/a.txt b/a.txt\n@@ -1,${n} +0,0 @@\n${lines.map(l => "-" + l).join("\n")}\ndiff --git a/${to} b/${to}\n@@ -0,0 +1,${n} @@\n${lines.map(l => "+" + l).join("\n")}\n`;
};

test("findMoves: a run of 5 or more removed lines re-added in another file is a move, and its rows are marked", () => {
  const files = parse(moveDiff(6));
  assert.deepEqual(findMoves(files).map(m => [m.from, m.to, m.len, m.dest]), [[[0, 1, 6], [1, 1, 6], 6, "b.txt"]]);
  assert.ok(files[0].rows.slice(1).every(r => r.mv) && files[1].rows.slice(1).every(r => r.mv));
});

test("findMoves: 4 lines are too few, and a file with its rows blanked (a generated file) receives no move", () => {
  assert.deepEqual(findMoves(parse(moveDiff(4))), []);
  assert.deepEqual(findMoves(parse(moveDiff(6)).map((f, i) => i ? { ...f, rows: [] } : f)), []);
});

// A block whose first or last lines are short and not in the target: the move must cover only the matched span,
// so its rows exist (draw() reads them) and are a removed row and an added row.
const shortEnds = (head, tail) => {
  const body = Array.from({ length: 20 }, (_, i) => `a line of text number ${i}`);
  const gone = [...head, ...body, ...tail];
  return `diff --git a/a.txt b/a.txt\n@@ -1,${gone.length} +0,0 @@\n${gone.map(l => "-" + l).join("\n")}\ndiff --git a/b.txt b/b.txt\n@@ -0,0 +1,20 @@\n${body.map(l => "+" + l).join("\n")}\n`;
};
const inRange = (files, moves) => moves.every(m => Array.from({ length: m.len }, (_, x) =>
  files[m.from[0]].rows[m.from[1] + x]?.k === "-" && files[m.to[0]].rows[m.to[1] + x]?.k === "+").every(Boolean));

test("findMoves: a block whose first lines are short and not in the target moves only its matched span", () => {
  const files = parse(shortEnds(["", "}"], []));
  const moves = findMoves(files);
  assert.deepEqual(moves.map(m => [m.from, m.to, m.len]), [[[0, 3, 22], [1, 1, 20], 20]]);
  assert.ok(inRange(files, moves));
  assert.ok(!files[0].rows[1].mv && !files[0].rows[2].mv && files[0].rows[3].mv);
});

test("findMoves: a block whose last lines are short and not in the target moves only its matched span", () => {
  const files = parse(shortEnds([], ["", "}"]));
  const moves = findMoves(files);
  assert.deepEqual(moves.map(m => [m.from, m.to, m.len]), [[[0, 1, 20], [1, 1, 20], 20]]);
  assert.ok(inRange(files, moves));
  assert.ok(files[0].rows.slice(1, 21).every(r => r.mv) && !files[0].rows[21].mv && !files[0].rows[22].mv);
});

// Blocks inside runs. diffOf({path: rows}) is a diff of rows written as git does ("-gone", "+new", " kept"); found() lists each move as
// "from first-last > to first-last: lines moved" by row number, the hunk header being row 0.
const diffOf = o => parse(Object.entries(o).map(([p, rows]) => `diff --git a/${p} b/${p}\n@@ -1 +1 @@\n${rows.join("\n")}\n`).join(""));
const found = files => findMoves(files).map(m => `${files[m.from[0]].path} ${m.from[1]}-${m.from[2]} > ${m.dest} ${m.to[1]}-${m.to[2]}: ${m.len}`);
const minus = l => l.map(t => "-" + t), plus = l => l.map(t => "+" + t);
const fn = (name, n = 6) => [`def ${name}(amounts):`, ...Array.from({ length: n - 2 }, (_, i) => `    ${name}_${i} = amounts["${name}"] * ${i}`), `    return ${name}_0`];
const marked = f => f.rows.filter(r => r.mv).map(r => r.t);

test("findMoves: one run of removed lines may go to several files, and what went nowhere stays a removed line", () => {
  const files = diffOf({ "all.py": minus([...fn("feed"), "", ...fn("dropped", 9), "", ...fn("drain", 8)]), "drain.py": plus(fn("drain", 8)), "feed.py": plus(fn("feed")) });
  assert.deepEqual(found(files), ["all.py 1-6 > feed.py 1-6: 6", "all.py 18-25 > drain.py 1-8: 8"]);
  assert.deepEqual(marked(files[0]), [...fn("feed"), ...fn("drain", 8)]);
});

test("findMoves: a small whole function with its comment reworded is a move, and only its equal lines are marked (PR 2's parseable)", () => {
  const parseable = comment => ["def parseable(diff, where):", comment, "    if re.search(r'^diff --git (\".*|.* b/.* b/.*)$', diff, re.M):",
    "        raise SystemExit(f\"{where}: not supported\")", "    return diff"];
  const old = parseable("    # BrightFlow's parser reads the path"), now = parseable("    # shared/diff.js parse reads the path");
  const files = diffOf({ "build.py": minus([...fn("brightflow_diff_js", 7), "", "", ...old, "", "", ...fn("build", 30)]), "gitread.py": plus(["import re", "", "", ...now]) });
  assert.deepEqual(found(files), ["build.py 8-14 > gitread.py 2-8: 6"]);
  for (const f of files) assert.deepEqual(marked(f), ["", "", ...old.filter((_, i) => i !== 1)]);
});

test("findMoves: lines added to or taken from a moved block do not cut it, and the two sides may differ in length", () => {
  const f = fn("feed", 20), files = diffOf({ "a.py": minus(f), "b.py": plus([...f.slice(0, 6), "    one = 1", "    two = 2", ...f.slice(6, 12), ...f.slice(13)]) });
  assert.deepEqual(found(files), ["a.py 1-20 > b.py 1-21: 19"]);
  assert.deepEqual(marked(files[0]), marked(files[1]));
});

test("findMoves: a small function that got a comment and a changed line on the way is one move (PR 2's git)", () => {
  const git = (...middle) => ["def git(repo, *args):", ...middle, "    if run.returncode:", "        raise SystemExit(f\"git failed in {repo}\")", "    return run.stdout"];
  const files = diffOf({ "build.py": minus([...git("    run = subprocess.run(args)"), "", "", ...fn("dropped", 9)]), "gitread.py": plus([...git("    # errors=replace:", "    # a file that", "    # is not UTF-8", "    run = subprocess.run(args, errors=1)"), "", ""]) });
  assert.deepEqual(found(files), ["build.py 1-7 > gitread.py 1-10: 6"]);
});

test("findMoves: an edit of 5 lines cuts a block in two, and so does a hunk header", () => {
  const f = fn("feed", 20), edit = ["    one = 1", "    two = 2", "    three = 3", "    four = 4", "    five = 5"];
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus([...f.slice(0, 10), ...edit, ...f.slice(10)]) })), ["a.py 1-10 > b.py 1-10: 10", "a.py 11-20 > b.py 16-25: 10"]);
  assert.deepEqual(found(diffOf({ "a.py": [...minus(f.slice(0, 10)), "@@ -90 +90 @@", ...minus(f.slice(10))], "b.py": plus(f) })), ["a.py 1-10 > b.py 1-10: 10", "a.py 12-21 > b.py 11-20: 10"]);
});

test("findMoves: rewritten code is not a move: too few of its lines are equal", () => {
  const f = fn("feed", 20);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(f.map((t, i) => i % 2 ? t + " + 1" : t)) })), []);
});

test("findMoves: of equal candidates the first file wins, a bigger block wins over both, and no line is in two moves", () => {
  const f = fn("feed"), g = fn("drain");
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(f), "c.py": plus(f) })), ["a.py 1-6 > b.py 1-6: 6"]);
  assert.deepEqual(found(diffOf({ "a.py": minus([...f, ...g]), "b.py": plus(f), "c.py": plus([...f, ...g]) })), ["a.py 1-12 > c.py 1-12: 12"]);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": minus(f), "c.py": plus(f) })), ["a.py 1-6 > c.py 1-6: 6"]);
});

test("findMoves: what a bigger block leaves of a smaller one is still a move", () => {
  const [f, g, h] = [fn("feed", 8), fn("drain", 8), fn("glow", 9)];   // g is wanted by both: c.py has g and h, b.py f and g
  assert.deepEqual(found(diffOf({ "a.py": minus([...f, ...g, ...h]), "b.py": plus([...f, ...g]), "c.py": plus([...g, ...h]) })), ["a.py 1-8 > b.py 1-8: 8", "a.py 9-25 > c.py 1-17: 17"]);
});

test("findMoves: common lines are no move: imports, blanks and braces, or a header that many files get", () => {
  const noise = ["import argparse", "from pathlib import Path", "#include <stdio.h>", "", "}", "", "using Statistics", "    }", "import subprocess"];
  assert.deepEqual(found(diffOf({ "a.py": minus(noise), "b.py": plus(noise) })), []);
  const header = Array.from({ length: 6 }, (_, i) => `# Licence text, line ${i}`), many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`n${i}.py`, plus(header)]));
  assert.deepEqual(found(diffOf({ "a.py": minus(header), ...many })), []);
});

test("findMoves: blank lines around a block move with it and count, but 3 of its lines must say something", () => {
  const blanks = l => ["", "", ...l, "", ""];
  assert.deepEqual(found(diffOf({ "a.py": minus(blanks(fn("feed", 3))), "b.py": plus(["import os", ...blanks(fn("feed", 3))]) })), ["a.py 1-7 > b.py 2-8: 7"]);
  assert.deepEqual(found(diffOf({ "a.py": minus(["gone = 1", ...blanks(fn("feed", 2))]), "b.py": plus(["fresh = 1", ...blanks(fn("feed", 2))]) })), []);
});

test("findMoves: code its own file adds again has not moved, also when another file gets a copy", () => {
  const f = fn("feed"), kept = " unchanged";
  assert.deepEqual(found(diffOf({ "a.py": [...minus(f), kept, ...plus(f)] })), []);
  const files = diffOf({ "a.py": [...minus(f), kept, ...plus(f)], "b.py": plus(f) });
  assert.deepEqual(found(files), []);
  assert.deepEqual(files.flatMap(marked), []);
  assert.deepEqual(found(diffOf({ "b.py": plus(f), "z.py": [...plus(f), kept, ...minus(f)] })), [], "nor when the copy's file comes first");
});

test("findMoves: a block goes on across an edit only when at least as many equal lines stand on one side of it", () => {
  const f = fn("feed", 20), edit = (...rows) => found(diffOf({ "a.py": minus(f), "b.py": plus(f.map((t, i) => rows.includes(i + 1) ? t + " # edited" : t)) }));
  assert.deepEqual(edit(16, 17, 18), ["a.py 1-20 > b.py 1-20: 17"]);   // 15 before it, 2 after
  assert.deepEqual(edit(13, 16, 17, 18), ["a.py 1-15 > b.py 1-15: 14"]);   // 2 before it, 2 after
});

test("findMoves: an edit with a short line right after it is crossed from below (optlang 629904c95)", () => {
  const step = v => ["    - name: Set up Python", `      uses: actions/setup-python@${v}`, "      with:", "        python-version: 3.12", "    - name: Install dependencies"];
  assert.deepEqual(found(diffOf({ "main.yml": minus(step("v2")), "test.yml": plus(step("v5")) })), ["main.yml 1-5 > test.yml 1-5: 4"]);
});

test("findMoves: a block that is indented more or less as a whole is a move that says so; blank lines may stay as they are", () => {
  const f = [...fn("feed"), "", ...fn("drain")], deeper = (l, by) => l.map(t => t && by + t), go = (gone, came) => findMoves(diffOf({ "a.py": minus(gone), "b.py": plus(came) })).map(m => [m.len, m.indent]);
  assert.deepEqual(go(f, f), [[13, 0]]);
  assert.deepEqual(go(f, deeper(f, "    ")), [[13, 4]]);
  assert.deepEqual(go(f, f.map(t => "    " + t)), [[13, 4]]);
  assert.deepEqual(go(deeper(f, "\t"), f), [[13, -1]]);
  const files = diffOf({ "a.py": minus(f), "b.py": plus(deeper(f, "  ")) }); findMoves(files);
  assert.deepEqual(marked(files[1]), deeper(f, "  "));
});

test("findMoves: lines that are not all indented by the same amount are no block", () => {
  const f = fn("feed", 12);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(f.map((t, i) => " ".repeat(i % 3 + 1) + t)) })), []);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(f.map((t, i) => (i < 6 ? "  " : "    ") + t)) })), ["a.py 1-6 > b.py 1-6: 6", "a.py 7-12 > b.py 7-12: 6"]);
});

test("findMoves: exact moves come first, and an indented block may stand inside one", () => {
  const f = fn("feed", 24), wrapped = f.map((t, i) => i > 7 && i < 16 ? "    " + t : t);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(wrapped) })), ["a.py 1-8 > b.py 1-8: 8", "a.py 9-16 > b.py 9-16: 8", "a.py 17-24 > b.py 17-24: 8"]);
  assert.deepEqual(found(diffOf({ "a.py": minus(f), "b.py": plus(f.map(t => "    " + t)), "c.py": plus(f) })), ["a.py 1-24 > c.py 1-24: 24"]);
});

test("findMoves: code its own file only indents has not moved, also when another file gets an indented copy", () => {
  const f = fn("feed"), deeper = f.map(t => "    " + t);
  assert.deepEqual(found(diffOf({ "a.py": [...minus(f), ...plus(deeper)], "b.py": plus(deeper) })), []);
});

test("findMoves: on 300 made-up diffs each move pairs equal lines in order, its spans hold only its own marked lines, no line is in two, and a second run finds the same", () => {
  let seed = 1; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
  let total = 0, indented = 0;
  for (let run = 0; run < 300; run++) {
    const o = {}, line = () => ["", "}", "import os", `value_${rnd(40)} = compute(1)`, `value_${rnd(40)} = compute(1)`, `value_${rnd(40)} = compute(1)`][rnd(6)];
    const deeper = l => { const by = "  ".repeat(rnd(3)); return l.map(t => t && by + t); };   // some blocks are indented as a whole
    const blocks = Array.from({ length: 4 }, () => Array.from({ length: 4 + rnd(12) }, line));
    for (const p of ["a", "b", "c"]) o[p] = Array.from({ length: 1 + rnd(5) }, () => {
      const k = ["-", "+"][rnd(2)]; return deeper(blocks[rnd(4)]).flatMap(t => rnd(12) ? [k + t] : rnd(3) ? [k + line()] : rnd(2) ? [k + t, k + line()] : [" " + t]); }).flat();
    const files = diffOf(o), moves = findMoves(files); total += moves.length;
    for (const m of moves) {
      const side = ([f, a, b], k) => { const s = files[f].rows.slice(a, b + 1); assert.ok(s[0].mv && s.at(-1).mv && s.every(r => r.k !== "h" && (!r.mv || r.k === k))); return s.filter(r => r.mv).map(r => r.t); };
      const gone = side(m.from, "-"), came = side(m.to, "+");
      assert.deepEqual(gone.map(t => t.trimStart()), came.map(t => t.trimStart())); assert.equal(gone.length, m.len); indented += !!m.indent;
      assert.ok(gone.every((t, i) => came[i].length - t.length === m.indent || (t === came[i] && !t.trim()))); assert.notEqual(m.from[0], m.to[0]); assert.equal(m.dest, files[m.to[0]].path);
    }
    for (const k of ["-", "+"]) assert.equal(files.flatMap(f => f.rows).filter(r => r.mv && r.k === k).length, moves.reduce((s, m) => s + m.len, 0));
    assert.deepEqual(findMoves(diffOf(o)), moves);
  }
  assert.ok(total - indented > 100 && indented > 100, `the made-up diffs hold moves: ${total}, ${indented} of them indented`);
});

test("findMoves: big diffs stay fast, whatever they hold: 20,000 changed lines never have all their pairs compared", () => {
  const seq = f => Array.from({ length: 10000 }, (_, i) => f(i)), files = l => Array.from({ length: 10 }, (_, i) => [`b${i}.py`, plus(l.slice(i * 1000, i * 1000 + 1000))]);
  const all = seq(i => `value_${i} = compute(1)`), rep = seq(i => `value_${i % 1000} = compute(1)`), shuffled = seq(i => `value_${i * 7 % 1000} = compute(1)`), same = seq(() => "value = compute(1)");
  for (const [name, gone, came] of [["all different", all, all.map((t, i) => i % 7 ? t : t + " # edited")], ["each line 10 times", rep, shuffled], ["all the same", same, same]]) {
    // counts how often a line's text is read, not the time, which depends on what else the machine does; all pairs would be 100 million
    let reads = 0; const parsed = diffOf({ "a.py": minus(gone), ...Object.fromEntries(files(came)) });
    parsed.forEach(f => f.rows.forEach(r => { const t = r.t; Object.defineProperty(r, "t", { get: () => (reads++, t) }); }));
    findMoves(parsed);
    assert.ok(reads < 2e7, `${name}: ${reads} reads`);
  }
});

test("findMoves: lines that repeat close together cost no more: twice the lines is about twice the work, not four times", () => {
  // groups of p different lines, each group k times in a row: doubles are p 1, k 2
  const lines = (p, k, n) => Array.from({ length: n }, (_, i) => `value_${Math.floor(i / (p * k))}_${i % p} = compute(1)`);
  const work = l => { let reads = 0; const files = diffOf({ "a.py": minus(l), "b.py": plus(l) });
    for (const r of files.flatMap(f => f.rows)) for (const p of ["k", "t"]) { const v = r[p]; Object.defineProperty(r, p, { get: () => (reads++, v) }); }
    const moves = findMoves(files); return [reads, moves.reduce((s, m) => s + m.len, 0)]; };
  for (const [p, k] of [[1, 2], [1, 3], [1, 10], ...[2, 3, 4, 5, 6, 7, 8, 9].flatMap(p => [[p, 2], [p, 3], [p, 10]])]) {
    const n = 4 * p * k * 5, [once, len] = work(lines(p, k, n)), [twice] = work(lines(p, k, 2 * n));
    assert.equal(len, n, `${p} lines ${k} times: the whole block moves`);
    assert.ok(twice < 2.5 * once, `${p} lines ${k} times: ${once} reads for ${n} lines, ${twice} for ${2 * n}`);
  }
});

test("findMoves: text in any script says something: Russian and Chinese lines move too", () => {
  for (const line of ["строка документа номер", "这是文档的一行内容非常重要请注意"]) {
    const l = ["а", "б", "в", "г", "д", "е"].map(x => `${line} ${x}`);
    assert.deepEqual(found(diffOf({ "a.md": minus(l), "b.md": plus(l) })), ["a.md 1-6 > b.md 1-6: 6"]);
  }
});

test("findMoves: a licence header is no move, whatever its comment sign, and code after it moves without it", () => {
  for (const sign of ["#", "//", " *", "--", ";", "%", "<!--"]) {
    const header = Array.from({ length: 8 }, (_, i) => `${sign} Licensed under the made-up licence, clause ${i}`);
    assert.deepEqual(found(diffOf({ "a.py": minus(["#!/bin/sh", "", ...header, "", ...fn("gone", 9)]), "b.py": plus([...header, "", ...fn("fresh", 9)]) })), [], sign);
    assert.deepEqual(found(diffOf({ "a.py": minus([...header, "", ...fn("feed")]), "b.py": plus([...header, "", ...fn("feed")]) })), ["a.py 10-15 > b.py 10-15: 6"], sign);
  }
});

test("findMoves: a licence header is no move when another year or a coding line stands above it (optlang 8b4a983c0)", () => {
  const licence = Array.from({ length: 8 }, (_, i) => `# Licensed under the made-up licence, clause ${i}`);
  assert.deepEqual(found(diffOf({ "a.py": minus(["# Copyright 2013 Ada Example", ...licence, "", ...fn("gone", 9)]),
    "b.py": plus(["# -*- coding: utf-8 -*-", "", "# Copyright 2017 Ada Example", ...licence, "", ...fn("fresh", 9)]) })), []);
});

test("findMoves: code and lists that start like a comment move from line 1 on", () => {
  for (const line of [i => `#define KEY_${i} ${i}`, i => `#box${i}{color:red}`, i => `* item number ${i}`]) {
    const l = Array.from({ length: 6 }, (_, i) => line(i));
    assert.deepEqual(found(diffOf({ "a": minus(l), "b": plus(l) })), ["a 1-6 > b 1-6: 6"], l[0]);
  }
});

test("findMoves: a comment that is not at the top of both files moves like code", () => {
  const note = Array.from({ length: 6 }, (_, i) => `# How the feed works, part ${i}`), move = to => found(diffOf({ "a.py": minus([...fn("gone"), ...note]), "b.py": plus(to) }));
  assert.deepEqual(move([...fn("fresh"), ...note]), ["a.py 7-12 > b.py 7-12: 6"]);
  assert.deepEqual(move(note), ["a.py 7-12 > b.py 1-6: 6"]);
  const later = diffOf({ "a.py": minus(note), "b.py": plus(note) }); for (const r of later.flatMap(f => f.rows)) { if (r.o) r.o += 40; if (r.n) r.n += 40; }   // a hunk at line 41
  assert.deepEqual(found(later), ["a.py 1-6 > b.py 1-6: 6"]);
});

test("findMoves: a good stretch stays one block when a badly edited one follows or precedes it", () => {
  const good = fn("good", 60), bad = fn("bad", 40), edit = (l, n) => l.map((t, i) => i % n === n - 1 ? t + " # edited" : t);
  const one = (gone, came) => findMoves(diffOf({ "a.py": minus(gone), "b.py": plus(came) })).map(m => m.len);
  const [after, before] = [one([...good, ...bad], [...edit(good, 6), ...edit(bad, 2)]), one([...bad, ...good], [...edit(bad, 2), ...edit(good, 6)])];
  assert.ok(after.length === 1 && after[0] >= 50, `${after}`);
  assert.ok(before.length === 1 && before[0] >= 50, `${before}`);
});
