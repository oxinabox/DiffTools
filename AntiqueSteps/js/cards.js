// What a comment looks like, as html`` (line.js): a card for a draft or a submitted comment (an outdated one says what it was on), and the composer.
// Pure: every value is escaped by html``, whatever a database row held. `me` is the viewer's user id, so their own comments say "you".
const label=(c,me)=>c.author==null?'reviewer':c.author===me?'you':c.author;
// What a comment is on, in words.
const whatOf=c=>c.scope==='node'?`the whole node ${c.node}`:c.scope==='file'?`the whole file ${c.path}`+(c.commit?` in commit ${short(c.commit)}: ${c.subject}`:''):c.scope?`the whole commit ${short(c.commit)}: ${c.subject}`:`${c.path} line ${c.line}`;
// older: the tip it was made on, if that is not the node's now; renamed: the new name of an outdated comment's file; gone: its node is not in the stack.
const card=(c,me)=>html`<div class="cmt ${c.draft?'draft':'sent'}" data-id="${c.id}"><div class="who"><b class="badge${c.draft?'':' sent'}">${c.draft?'Draft':'Submitted'}</b>${label(c,me)}${c.draft?' · not submitted':''}${c.older?` · made on ${c.older}, before the newest commits`:''}</div>${
 c.gone?html`<div class="on">On ${c.node}</div>`:''}${
 c.scope?c.outdated||c.gone?html`<blockquote>On ${whatOf(c)}${c.renamed?` (now ${c.renamed})`:''}</blockquote>`:'':c.outdated||c.gone?html`<blockquote><code>${c.path}:${c.line} (${c.side})</code> <code class="quote">${c.text}</code></blockquote>`:''}<p>${c.body}</p>${
 c.draft?html`<div class="acts"><button class="edit">Edit</button><button class="del">Delete</button></div>`:''}</div>`;
// A verdict draft on a node that is not in the stack (one that is has its panel: verdicts.js).
const verdictCard=(d,me)=>html`<div class="cmt draft" data-id="${d.id}"><div class="who"><b class="badge">Draft</b>${label(d,me)} · not submitted</div><p>Verdict on ${d.node}: ${d.verdict}${d.blocking?', blocking':''}</p><div class="acts"><button class="vdrop">Discard draft</button></div></div>`;
const composerHtml=c=>html`<form class="composer" aria-label="Comment on ${whatOf(c)}"><div class="where">${c.edit?'Edit draft':'New comment'} on ${c.scope?whatOf(c):html`<code>${c.path}:${c.line}</code> (${c.side})`}</div><textarea rows="3" maxlength="4000" aria-label="Your comment on ${whatOf(c)}"></textarea><div class="acts"><button type="submit" class="save">Save draft</button><button type="button" class="cancel">Cancel</button></div></form>`;
