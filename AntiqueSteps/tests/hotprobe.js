// The viewer's hot reload: the page hands over its snapshot function and a ready callback; the saved state comes back after a
// republish. check.sh's stub (see there) keeps both, and this probe plays the viewer: restore, change, read the snapshot.
// The page was built with --node B1, so B1 is what an unknown saved id falls back to.
(async () => {
  const $ = id => document.getElementById(id), tick = () => new Promise(r => setTimeout(r));
  const state = () => ({ snap: window.__snap(), pressed: [...document.querySelectorAll("#diagram .book[aria-pressed=true]")].map(b => b.id),
                         shown: [...document.querySelectorAll("section.node")].map(n => n.id), open: [...document.querySelectorAll("details[open]")].map(e => e.id),
                         attr: document.documentElement.dataset.look, picked: $("theme").value });
  // the ids of B1's and A1's commits, from the page's data (the other node's commits are not in the DOM)
  const nodes = JSON.parse($("data").textContent).nodes, commit = (id, i) => { const n = nodes.find(n => n.id === id); return `c-${id}-${n.commits[i].sha.slice(0, 12)}`; };
  const [b1, a1] = [commit("B1", 0), commit("A1", 0)], out = { b1, a1 };
  window.__start({ sel: "C1", open: [b1, "c-gone-123"] }); out.restored = state();
  window.__start({ sel: "ZZ", open: [b1], theme: "nope" }); out.unknown = state();   // an unknown theme id falls back to the stack's
  window.__start({ sel: ["A1", "B1"] }); out.oldPage = state();   // what a page from before select-one saved
  $("book-A1").click(); out.clicked = state();
  $(a1).open = true; await tick(); out.opened = state();
  $("book-B1").click(); await tick(); $(b1).open = true; await tick(); out.away = state(); $(b1).open = false; await tick();   // toggling B1's commit must not drop A1's
  $("book-A1").click(); await tick(); out.back = state();
  $(a1).open = false; await tick(); out.closed = state();   // closing a commit drops it from the snapshot
  window.__start({ sel: "A1", theme: "paperink" }); out.themed = state();   // a saved theme comes back, on the page root and in the picker
  const pressed = () => [...document.querySelectorAll("#scheme [aria-pressed=true]")].map(b => b.dataset.scheme), attr = () => document.documentElement.getAttribute("data-theme");
  window.__start({ sel: "A1", theme: "paperink", scheme: "dark" }); out.schemed = window.__snap(); out.schemedAttr = attr(); out.schemedPressed = pressed();   // a saved scheme comes back
  window.__start({ sel: "A1", theme: "paperink" }); out.noScheme = window.__snap().scheme; out.noSchemeAttr = attr(); out.noSchemePressed = pressed();   // none saved: System
  window.__start({ sel: "A1", theme: "paperink", scheme: "neon" }); out.badScheme = window.__snap().scheme;   // an unknown saved scheme: System
  $("scheme-light").click(); out.clickedScheme = window.__snap().scheme; out.clickedAttr = attr(); $("scheme-system").click();
  $("theme").value = "library"; $("theme").dispatchEvent(new Event("change")); out.picked = state();   // choosing one in the picker changes the snapshot
  window.scrollTo(0, 1500); out.y0 = scrollY; $(commit("A1", 1)).open = true; await tick(); out.y1 = scrollY;   // opening a commit must not scroll the page
  const pre = document.createElement("pre"); pre.id = "hot"; pre.textContent = JSON.stringify(out); document.body.append(pre);
})();
