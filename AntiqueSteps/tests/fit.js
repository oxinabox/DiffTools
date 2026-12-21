// Run in the built page by check.sh (after the page script): do the books' texts sit inside their books?
// Appends <pre id="books"> holding {bad: [problems], texts: {id: {ttl, sum, st, tag}}} for check.sh to read.
{ // a block, so its names do not clash with probe.js, loaded into the same page
const bad = [], texts = {};
for (const b of document.querySelectorAll("#diagram .book")) {
  const box = b.getBoundingClientRect(), text = c => b.querySelector(c).textContent;
  texts[b.id.slice(5)] = { ttl: text(".ttl"), sum: text(".sum"), st: text(".st"), tag: b.tagName };
  if (b.scrollHeight > b.clientHeight + .5) bad.push(`${b.id} holds more than its height`);
  for (const part of b.querySelectorAll(".id, code, .st, .ttl, .sum")) {
    const r = part.getBoundingClientRect();
    if (r.left < box.left - .5 || r.right > box.right + .5 || r.top < box.top - .5 || r.bottom > box.bottom + .5) bad.push(`${b.id} ${part.className || part.tagName} is outside its book`);
    // a very long id is cut with an ellipsis by design (and whole in the tooltip); everything else must show in full or be line-clamped
    if (part.className !== "id" && part.scrollWidth > part.clientWidth + .5) bad.push(`${b.id} ${part.className || part.tagName} is wider than its box`);
  }
}
// the selected book is inside the diagram's scrolling panel's visible part
const panel = document.getElementById("diagram").parentElement.getBoundingClientRect(), sel = document.querySelector("#diagram .book[aria-pressed=true]")?.getBoundingClientRect();
const selectedInView = !sel || (sel.left >= panel.left - .5 && sel.right <= panel.right + .5);
const pre = document.createElement("pre"); pre.id = "books"; pre.hidden = true;  // hidden: its text must not widen the page the layout checks measure
 pre.textContent = JSON.stringify({ bad, texts, selectedInView }); document.body.append(pre);
}
