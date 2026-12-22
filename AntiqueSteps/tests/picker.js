// The picker tells the truth: node picker.js PAGE.html THEME_ID DISPLAY_NAME. PAGE was built with "theme": THEME_ID in its stack.json, so the
// page root's data-theme, the select's value and the option the reader sees (its text) must all be that theme, not the default.
// (The other source of the active theme, the viewer's saved snapshot, is checked by hotprobe.js.) Exits 1, saying what differs.
const { launch } = require("./cdp");
const [page, id, name] = process.argv.slice(2);
if (!name) { console.error("usage: picker.js PAGE.html THEME_ID DISPLAY_NAME"); process.exit(2); }
(async () => {
  const b = await launch();
  try {
    await b.open(page, 1366);
    const got = await b.ev(`({ attr: document.documentElement.dataset.theme, value: document.getElementById("theme").value,
      shown: document.getElementById("theme").selectedOptions[0]?.textContent })`);
    const want = { attr: id, value: id, shown: name };
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`a stack.json theme is opened but the picker says otherwise: ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);   // not process.exit: finally must close chromium
    console.log(`picker ok: ${name}`);
  } finally { await b.close(); }
})().catch(e => { console.error("AntiqueSteps picker.js: " + e.message); process.exit(1); });
