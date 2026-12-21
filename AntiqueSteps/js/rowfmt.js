


const cls={'+':'a','-':'d',' ':'',h:'h'},sign={'+':'+','-':'−',' ':'',h:''};
const noteHtml=n=>`<aside class="note"><b>${esc(n.author||'Note')}:</b> ${esc(n.text)}</aside>`;
const sets=[];
