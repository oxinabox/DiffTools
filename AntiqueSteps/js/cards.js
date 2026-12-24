// What a comment looks like, as html`` (line.js): a card for a draft or a submitted comment (an outdated one quotes its line), and the composer.
// Pure: every value is escaped by html``, whatever a database row held. `me` is the viewer's user id, so their own comments say "you".
const label=(c,me)=>c.author==null?'reviewer':c.author===me?'you':c.author;
const card=(c,me)=>html`<div class="cmt ${c.draft?'draft':'sent'}" data-id="${c.id}"><div class="who"><b class="badge${c.draft?'':' sent'}">${c.draft?'Draft':'Submitted'}</b>${label(c,me)}${c.draft?' · not submitted':''}</div>${
 c.outdated?html`<blockquote><code>${c.path}:${c.line} (${c.side})</code> <code class="quote">${c.text}</code></blockquote>`:''}<p>${c.body}</p>${
 c.draft?html`<div class="acts"><button class="edit">Edit</button><button class="del">Delete</button></div>`:''}</div>`;
const composerHtml=c=>html`<form class="composer" aria-label="Comment on ${c.path} line ${c.line}"><div class="where">${c.edit?'Edit draft':'New comment'} on <code>${c.path}:${c.line}</code> (${c.side})</div><textarea rows="3" maxlength="4000" aria-label="Your comment on ${c.path} line ${c.line}"></textarea><div class="acts"><button type="submit" class="save">Save draft</button><button type="button" class="cancel">Cancel</button></div></form>`;
