const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { load } = require("./load.js");
const { planSubmit } = load(["planSubmit"], "AntiqueSteps/js/line.js", "AntiqueSteps/js/verdict.js", "AntiqueSteps/js/db.js");
const skill = fs.readFileSync(path.join(__dirname, "..", "SKILL.md"), "utf8");
const block = info => JSON.parse(skill.match(new RegExp("```json " + info + "\\n([\\s\\S]*?)\\n```"))[1]);
const kind = v => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const shape = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, kind(o[k])]));

// What the page writes for a draft with the fields a draft has (comments.js saveCompose) and the example SKILL.md shows.
const drafted = { id: "d1", node: "A1", commit: null, tip: "t".repeat(40), path: "src/foo.py", side: "new", line: 12, text: "total = sum(items)", key: "k", body: "Why?", author: "u_1", at: 1766400000000 };

test("SKILL.md's worked examples have the shapes the page writes", () => {
  const plan = planSubmit([drafted], "u_1", "b-1", 1766400000500);
  assert.deepEqual(shape(block("comment-row")), shape(plan.rows[0].data), "a comment row");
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
  assert.match(skill, /without `user`, .*comments are off with a note/, "no user id, no comments: nothing is written to a path others can read");
  assert.doesNotMatch(skill, /`drafts\/`/);
});

test("SKILL.md no longer sends the agent to the shell's comment box", () => {
  assert.doesNotMatch(skill, /composer_only|read_comments/);
});
