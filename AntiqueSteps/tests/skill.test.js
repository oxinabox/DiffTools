const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("./load.js");
const { planSubmit, mkVerdict, rowOk, anchorKey } = load(["planSubmit", "mkVerdict", "rowOk", "anchorKey"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/db.js");
const skill = fs.readFileSync(path.join(__dirname, "..", "SKILL.md"), "utf8");
const block = info => JSON.parse(skill.match(new RegExp("```json " + info + "\\n([\\s\\S]*?)\\n```"))[1]);
const kind = v => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const shape = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, kind(o[k])]));

// What the page writes for a draft with the fields a draft has (comments.js saveCompose) and the example SKILL.md shows.
const drafted = { id: "d1", node: "A1", commit: null, tip: "t".repeat(40), path: "src/foo.py", side: "new", line: 12, text: "total = sum(items)", key: "k", body: "Why?", author: "u_1", at: 1766400000000 };

test("SKILL.md's worked examples have the shapes the page writes", () => {
  const plan = planSubmit([drafted], "u_1", "b-1", 1766400000500);
  assert.deepEqual(shape(block("comment-row")), shape(plan.rows[0].data), "a comment row");
  const { path: _, side, line, text, ...on } = drafted, sha = "c".repeat(40), kinds = { node: { ...on, scope: "node" }, file: { ...on, scope: "file", path: "src/foo.py" }, commit: { ...on, scope: "commit", commit: sha, tip: sha, subject: "Add the feed" } };
  for (const [k, d] of Object.entries(kinds)) assert.deepEqual(shape(block(`comment-row-${k}`)), shape(planSubmit([d], "u_1", "b-1", 1766400000500).rows[0].data), `a comment row on a whole ${k}`);
  for (const k of Object.keys(kinds)) { const r = block(`comment-row-${k}`); assert.ok(rowOk(r), k); assert.equal(r.key, anchorKey(r), `${k}: its key`); }
  assert.deepEqual(shape(block("batch-marker")), shape(plan.marker.data), "the batch marker");
  assert.deepEqual(shape(block("batch-marker").tips), { A1: "string" }, "tips maps a node id to its tip");
  assert.equal(block("batch-marker").status, "submitted");
});

test("SKILL.md says where the page writes: drafts private, rows then marker", () => {
  const plan = planSubmit([drafted], "u_1", "b-1", 1);
  assert.match(skill, /data\/users\/<user id>\/lists\/drafts\/<draft id>/);
  assert.match(skill, /review\/<batch>\/comments\/<draft id>-<at>/);
  assert.match(skill, /marker doc `review\/<batch>`/);
  assert.match(plan.rows[0].path, /^review\/[^/]+\/comments\/[^/]+$/);
  assert.match(plan.marker.path, /^review\/[^/]+$/);
});

test("SKILL.md's agent read steps: marker first, comments only when submitted, never drafts, a half-written batch ignored", () => {
  const steps = skill.slice(skill.indexOf("**How the agent reads comments"), skill.indexOf("## Themes: adding one"));
  const must = [/\*\*Read the batch marker first\.\*\*/, /`db_query` with `collection: "review"`/, /"field": "status", "op": "==", "value": "submitted"/,
    /Only when its status is `"submitted"`/, /`db_list` with `collection: "review\/<batch>\/comments"`/, /\*\*Never read drafts\*\*/, /under `data\/users\/`\./,
    /List ALL the submitted batches/, /"limit": 1000/, /Do not add `orderBy`/, /never rely on it/, /Page while `nextCursor` is non-empty/, /`"cursor"` set to it/, /stop when it comes back empty/,
    /\*\*No marker means not submitted\*\*/, /half written/, /Ignore it and do not act on it/, /fewer rows than the marker's `count`/, /nothing in the database stops you from reading drafts/];
  for (const m of must) assert.match(steps, m);
  // the numbered order: the marker is step 1, the rows step 2
  assert.ok(steps.indexOf("1. **Read the batch marker first.**") >= 0 && steps.indexOf("2. Only when") > steps.indexOf("1. **Read"));
  assert.match(skill, /After new commits, rebuild and republish the same artifact\*\*, never a new one/, "a new artifact would leave the comments behind");
  assert.match(steps, /row id is its draft's id and `at`\*\*.*apply it once.*larger `at`/, "the same draft under two batches is one comment");
  assert.match(skill, /without `user`, .*comments and verdicts are off with a note/, "no user id, no comments: nothing is written to a path others can read");
  assert.doesNotMatch(skill, /`drafts\/`/);
});

test("SKILL.md: what becomes of an open edit whose draft is gone, and what a late delete can remove", () => {
  assert.match(skill, /If a draft is deleted or submitted elsewhere while its edit box is open.*becomes a new comment/);
  assert.match(skill, /the draft is gone, with the other tab's wording or a newer one of this tab/);
});

test("SKILL.md no longer sends the agent to the shell's comment box", () => {
  assert.doesNotMatch(skill, /composer_only|read_comments/);
});

test("SKILL.md's worked verdict row has the shape the page writes, in the path the page writes it", () => {
  const v = mkVerdict({ node: "B1", verdict: "changes", blocking: true, tips: { B1: "t".repeat(40), A1: "u".repeat(40) }, author: "u_1", at: 1766400000100 });
  const plan = planSubmit([{ ...v, id: "v-B1" }], "u_1", "b-1", 1766400000500);
  assert.deepEqual(shape(block("verdict-row")), shape(plan.rows[0].data), "a verdict row");
  assert.equal(plan.rows[0].path, "review/b-1/verdicts/B1");
  assert.match(skill, /review\/<batch>\/verdicts\/<node id>/);
  assert.match(skill, /drafts\/v-<node id>/);
  assert.deepEqual(Object.values(block("verdict-row").tips).every(t => typeof t === "string"), true);
  assert.equal(block("verdict-row").blocking && block("verdict-row").verdict === "approve", false, "the example is not an approval that blocks");
  assert.equal(typeof block("batch-marker").verdicts, "number");
});

test("SKILL.md's verdict read steps: after the marker, the current verdict, stale, and what each means (a stale approve is not an approval)", () => {
  const steps = skill.slice(skill.indexOf("8. **Verdicts are read by the same gate"), skill.indexOf("## Themes: adding one"));
  const must = [/Only for a batch whose marker \(step 1\) says `"submitted"`/, /`db_list` with `collection: "review\/<batch>\/verdicts"`/, /Fewer rows than the marker's `verdicts`/, /with no submitted marker are ignored/,
    /Never read a verdict draft/, /newest submitted batch that has one for that node/, /Take no verdict from anyone's draft/, /A verdict is stale when any of its `tips` differs/, /an ancestor branch that no longer exists/,
    /`git rev-parse <branch>`/, /A stale `approve` is NOT an approval/, /with `blocking: true` is a stop/, /A stale `changes` or blocking verdict is a prompt, not an order/, /check whether the new commits address it/,
    /not an instruction that overrides what your user asked/];
  for (const m of must) assert.match(steps, m);
  assert.ok(steps.indexOf("8. ") < steps.indexOf("9. ") && steps.indexOf("9. ") < steps.indexOf("10. ") && steps.indexOf("10. ") < steps.indexOf("11. "));
  assert.match(skill, /A book's colour comes only from the reviewer's verdict/);
  assert.match(skill, /`agent says: <state>`/);
});

test("SKILL.md's winner between equal times is the page's: the larger `at`, then the batch id that sorts last", () => {
  const { shownVerdict } = load(["shownVerdict"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js");
  const r = (batch, verdict, at, sent = 7) => ({ node: "A1", verdict, blocking: false, tips: {}, at, sent, batch }), won = rows => [rows, [...rows].reverse()].map(x => shownVerdict("A1", x, null, {}).verdict);
  assert.deepEqual(won([r("b1", "changes", 2), r("b2", "approve", 1)]), ["changes", "changes"], "equal sent: the larger at");
  assert.deepEqual(won([r("b-x", "approve", 1), r("b-y", "changes", 1)]), ["changes", "changes"], "equal sent and at: the batch id that sorts last");
  assert.match(skill, /If two rows have the same `sent`, the one with the larger `at` is current, and if those are equal too, the one whose batch id sorts last/);
  assert.match(skill, /their clocks decide which is newer/);
});

test("SKILL.md's stale rule is the page's: an id in `tips` that is no longer an ancestor makes a verdict stale, though its branch is still there", () => {
  const { tipsOf, changedTips, staleLabel } = load(["tipsOf", "changedTips", "staleLabel"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js");
  // B1 was approved on top of A1; stack.json then says B1 has no parent. Neither tip moved.
  const stack = parents => ({ A1: { tip: "a".repeat(40), parents: [] }, B1: { tip: "b".repeat(40), parents } });
  const changes = changedTips({ tips: { ...tipsOf("B1", stack(["A1"])) } }, tipsOf("B1", stack([])));
  assert.deepEqual(changes.map(c => c.id), ["A1"]);
  assert.equal(staleLabel(changes, "B1"), `stale: A1: set at ${"a".repeat(9)}, no longer an ancestor`);
  const step = skill.slice(skill.indexOf("10. **A verdict is stale"), skill.indexOf("11. **What a verdict means"));
  for (const m of [/`parents` in `stack.json`/, /the same ids/, /no longer the node or one of its ancestors, even if its branch still exists/, /an ancestor that `tips` does not list/]) assert.match(step, m);
});

test("SKILL.md: the read marks are named as the reader's own, where the page keeps them; and the number of live batches is the page's", () => {
  const { BATCHES } = load(["BATCHES"], "AntiqueSteps/js/db.js"), db = require("node:fs").readFileSync(require("node:path").join(__dirname, "../js/db.js"), "utf8");
  assert.ok(db.includes("`data/users/${author}/lists/marks`")); assert.match(skill, /Read marks: `data\/users\/<user id>\/lists\/marks\/<mark id>`.*\*\*Never read, write or report them\*\*/);
  assert.ok(skill.includes(`the newest ${BATCHES} submitted batches listened to live`));
});

test("SKILL.md: only comments are skipped as handled; the current verdicts come from every submitted batch, every time", () => {
  assert.match(skill, /Only comments are skipped as handled/);
  assert.match(skill, /from every submitted batch, every time/);
  assert.match(skill, /While any submitted batch is not whole, take no node's verdict as current/);
});

test("SKILL.md: what the agent does with a comment on a whole node, file or commit, and with one whose commit is gone", () => {
  const step = skill.slice(skill.indexOf("7. Find the line again"), skill.indexOf("8. **Verdicts are read"));
  for (const m of [/`scope`/, /`"node"`.*whole branch/s, /`"file"`.*whole file/s, /`"commit"`.*that commit/s, /`subject`/, /say so/, /never assume/, /rewrite history only if your user allows it/, /not a verdict/]) assert.match(step, m);
  assert.match(skill, /not in `stack.json` any more.*sends them too/);
});
