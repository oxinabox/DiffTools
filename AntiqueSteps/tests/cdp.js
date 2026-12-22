// A headless Chromium driven over the DevTools protocol (node 22 has WebSocket), shared by styles.js and themes.js.
//   const b = await launch();  await b.open(file, 1366, 900);  await b.ev("document.title");  await b.close();
// cmd(method, params) gives the result or throws; ev(expression) the value of an expression (promises awaited); on(method, fn) hears events;
// scheme("dark"|"light") emulates prefers-color-scheme; reduceMotion(true) emulates prefers-reduced-motion.
const { spawn } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");

exports.launch = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "as-cdp-"));
  const chrome = spawn(process.env.CHROMIUM || "chromium", ["--headless", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"], detached: true, env: { ...process.env, TMPDIR: dir } });   // TMPDIR: its org.chromium.* scratch folder goes with the profile
  // Chromium's helper processes keep writing into the profile after the main one exits: kill the whole group, then remove the profile (best effort).
  const close = async () => { try { process.kill(-chrome.pid); } catch {} await new Promise(r => setTimeout(r, 300)); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {} };
  // Whatever ends the script (process.exit, an uncaught error, a normal end) kills the browser's whole process group and removes its profile, synchronously.
  process.on("exit", () => { try { process.kill(-chrome.pid, "SIGKILL"); } catch {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, async () => { await close(); process.exit(130); });  // chromium is detached, so Ctrl-C would not reach it
  const url = await new Promise((res, rej) => {
    let buf = ""; chrome.stderr.on("data", c => { buf += c; const m = buf.match(/DevTools listening on (ws:\S+)/); if (m) res(m[1]); });
    chrome.on("exit", () => rej(new Error("chromium exited before it was ready")));
    setTimeout(() => rej(new Error("chromium gave no DevTools address in 30 s")), 30000).unref();
  });
  const ws = new WebSocket(url), pending = new Map(), listeners = []; let next = 0;
  await new Promise(r => ws.addEventListener("open", r));
  ws.addEventListener("message", ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else listeners.filter(l => l.method === m.method).forEach(l => l.fn(m.params));
  });
  // a browser that dies mid-run must fail the script, not leave promises that never settle (node would then exit 0)
  let closed = false;
  ws.addEventListener("close", () => { closed = true; for (const p of pending.values()) p.rej(new Error("chromium closed the DevTools connection")); pending.clear(); });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { if (closed) return rej(new Error("chromium closed the DevTools connection")); const id = ++next; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const cmd = (method, params) => send(method, params, sessionId), on = (method, fn) => listeners.push({ method, fn });
  await cmd("Page.enable"); await cmd("Network.enable");
  const ev = async expression => {
    const r = await cmd("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  // setEmulatedMedia replaces the whole list, so every feature set so far is sent each time
  const features = {};
  const media = async (name, value) => { features[name] = value; return cmd("Emulation.setEmulatedMedia", { features: Object.entries(features).map(([name, value]) => ({ name, value })) }); };
  return {
    cmd, on, ev, close,
    // loads the page at a viewport size and waits for its load event (the page script is inline, so it has run by then)
    async open(file, width, height = 900, query = "") {
      await cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      const loaded = new Promise(r => on("Page.loadEventFired", r));
      await cmd("Page.navigate", { url: "file://" + path.resolve(file) + query });
      await loaded; await ev("document.fonts.ready.then(() => 1)");
    },
    scheme: s => media("prefers-color-scheme", s),
    reduceMotion: on_ => media("prefers-reduced-motion", on_ ? "reduce" : "no-preference"),
    // a PNG of the whole page (not just the viewport) as a Buffer
    async shot() {
      const { w, h } = await ev("({ w: document.documentElement.clientWidth, h: document.documentElement.scrollHeight })");
      return Buffer.from((await cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })).data, "base64");
    },
  };
};
