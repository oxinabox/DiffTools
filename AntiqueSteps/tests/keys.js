// Keyboard-only use of the diagram, with real (trusted) key events through Chromium's DevTools protocol, since a scripted
// KeyboardEvent does not make a button click. Usage: node keys.js PAGE.html. Exits 1, saying why, if a step differs.
// Tab reaches the colour-scheme toggle (one stop), then the theme picker, then the books with a branch, in order, and none of the pending ones; Space and Enter select; the selected book keeps focus.
const { spawn } = require("child_process"), assert = require("node:assert/strict"), fs = require("fs"), os = require("os"), path = require("path");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keys-"));
const chrome = spawn(process.env.CHROMIUM || "chromium", ["--headless", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"], detached: true, env: { ...process.env, TMPDIR: dir } });
// Chromium's helper processes keep writing into the profile after the main one exits: kill the whole group, then remove the profile (best effort).
const done = code => { try { process.kill(-chrome.pid); } catch {} setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {} process.exit(code); }, 300); };
// Whatever ends the script (process.exit, an uncaught error, a normal end) kills the browser's whole process group and removes its profile, synchronously.
process.on("exit", () => { try { process.kill(-chrome.pid, "SIGKILL"); } catch {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => done(130));  // chromium is detached, so Ctrl-C would not reach it
setTimeout(() => { console.error("AntiqueSteps check failed: keys.js timed out"); done(1); }, 60000);

let buffered = "";
chrome.stderr.on("data", async chunk => {
  buffered += chunk;
  const url = buffered.match(/DevTools listening on (ws:\S+)/)?.[1];
  if (!url) return;
  buffered = "";
  try { await run(url); done(0); } catch (e) { console.error("AntiqueSteps check failed: keyboard use of the books: " + e.message); done(1); }
});

async function run(url) {
  const ws = new WebSocket(url), pending = new Map(); let next = 0;
  await new Promise(r => ws.addEventListener("open", r));
  let loaded; const onLoad = new Promise(r => loaded = r);
  ws.addEventListener("message", ({ data }) => { const m = JSON.parse(data); pending.get(m.id)?.(m); if (m.method === "Page.loadEventFired") loaded(); });
  const send = (method, params = {}, sessionId) => new Promise(r => { const id = ++next; pending.set(id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  const cmd = (method, params) => send(method, params, sessionId);
  await cmd("Page.enable");
  await cmd("Page.navigate", { url: "file://" + path.resolve(process.argv[2]) });
  await onLoad;  // the page script is inline, so it has run by the load event
  const read = async () => (await cmd("Runtime.evaluate", { expression: `JSON.stringify({ focus: document.activeElement.id, pressed: [...document.querySelectorAll('#diagram [aria-pressed=true]')].map(b => b.id), sections: [...document.querySelectorAll('section.node')].map(s => s.id) })`, returnByValue: true })).result.result.value;
  const key = async (k, code, vk, text) => { for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "keyDown" && text ? { text } : {}) }); return JSON.parse(await read()); };
  const tab = () => key("Tab", "Tab", 9), space = () => key(" ", "Space", 32, " "), enter = () => key("Enter", "Enter", 13, "\r");
  const at = (s, focus, node) => assert.deepEqual(s, { focus: "book-" + focus, pressed: ["book-" + node], sections: ["node-" + node] });

  assert.equal((await tab()).focus, "scheme-system", "the first Tab lands on the colour-scheme toggle, in the header");
  assert.equal((await tab()).focus, "theme", "the second lands on the theme picker, beside it");
  at(await tab(), "A1", "A1");              // the next lands on the first book, which is the selected one
  at(await tab(), "A2", "A1");              // Tab alone selects nothing
  at(await space(), "A2", "A2");            // Space selects, and the book keeps focus
  at(await tab(), "B1", "A2");
  at(await enter(), "B1", "B1");            // so does Enter
  at(await tab(), "C1", "B1");
  const after = await tab();                // D and E are pending: the next stop is outside the diagram
  assert.ok(!/^book-/.test(after.focus), `Tab went on to ${after.focus}, past C1`);
  assert.deepEqual(after.pressed, ["book-B1"]);
}
