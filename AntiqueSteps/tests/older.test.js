// Which draft is older than what its writer has already submitted (line.js newerSent): said only when the times prove it.
const test = require("node:test"), assert = require("node:assert/strict"), { load } = require("./load.js");
const { newerSent } = load(["newerSent"], "AntiqueSteps/js/line.js");
const verdict = (at, o = {}) => ({ kind: "verdict", node: "A1", verdict: "approve", author: "u1", at, ...o }), sentV = (at, o = {}) => ({ node: "A1", verdict: "changes", author: "u1", at, batch: "b" + at, sent: at + 1, ...o });
const comment = (at, o = {}) => ({ id: "d1", node: "A1", author: "u1", at, ...o }), sentC = (at, o = {}) => ({ id: `d1-${at}`, node: "A1", author: "u1", at, batch: "b" + at, ...o });

test("a verdict draft: the latest later one that the same reviewer submitted for the same node", () => {
  assert.equal(newerSent(verdict(10), [], [sentV(20), sentV(30), sentV(5)])?.at, 30);
  for (const [why, row] of [["an earlier one", sentV(5)], ["the draft itself, sent", sentV(10)], ["another reviewer's", sentV(20, { author: "u2" })], ["another node's", sentV(20, { node: "B1" })]]) assert.equal(newerSent(verdict(10), [], [row]), undefined, why);
});

test("a comment draft: a later wording of that very comment, by its writer", () => {
  assert.equal(newerSent(comment(10), [sentC(20)], [sentV(99)])?.at, 20);
  for (const [why, row] of [["an earlier wording", sentC(5)], ["another comment", sentC(20, { id: "d2-20" })], ["an id that only begins like it", sentC(20, { id: "d1-x-20" })], ["another writer's row", sentC(20, { author: "u2" })]]) assert.equal(newerSent(comment(10), [row], []), undefined, why);
});
