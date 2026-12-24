// Verdicts on screen for the checks that look at pixels (themes.js, coexist.js, verdictshots.js): after commentfx's populate, put into the db stub, as another tab or an earlier
// session would have left them: a submitted approval of A1, a submitted blocking comment-only verdict of B1, a submitted approval of C1 set on an older tip of A1 (so it is stale), and
// this user's own draft of A2: changes. The page shows each on its book, and (for the node shown) in its panel. Usage: await addVerdicts(b) once the page is populated.
exports.addVerdicts = async b => {
  await b.ev(`(() => { const D = JSON.parse(document.getElementById("data").textContent), by = Object.fromEntries(D.nodes.map(n => [n.id, n]));
    const anc = (id, o = {}) => { o[id] = by[id].tip; (by[id].parents || []).forEach(p => anc(p, o)); return o; };
    const row = (node, verdict, blocking, tips) => __db.put("review/bv/verdicts/" + node, { node, verdict, blocking, tips, author: "u2", at: 5, batch: "bv", sent: 6 });
    row("A1", "approve", false, anc("A1")); row("B1", "comment", true, anc("B1")); row("C1", "approve", false, { ...anc("C1"), A1: "8c4e1b7a92d05f36c1a4b8e7d2f9a0c35b6e1d48" });   // a made-up older tip that reads like a sha: this shows in the README's pictures
    __db.put("review/bv", { status: "submitted", count: 0, verdicts: 3, at: 6 });
    __db.put("data/users/u1/lists/drafts/v-A2", { kind: "verdict", node: "A2", verdict: "changes", blocking: false, tips: anc("A2"), author: "u1", at: 7 }); })()`);
  for (let i = 0; i < 60; i++) { if (await b.ev(`document.querySelectorAll("#diagram .seal:not([hidden])").length === 4`)) return; await new Promise(r => setTimeout(r, 50)); }
  throw new Error("the page did not show the four verdict seals");
};
