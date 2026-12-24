// A clock that only the test moves, for the tests that depend on when things happen: const b = await launch(); await require("./clock").install(b);
// In every page `b` opens after that, setTimeout, setInterval and Date.now stand still until `await b.pass(ms)` moves them on: one timer at a time, in order, each with all its promises settled before the next.
// The page, the db stub and the test then share one time, so a busy machine makes a run slower and changes nothing in it. (Real sleeps raced the page's own timers.)
// THROTTLE=20 in the environment runs the page on a processor 20 times slower.
const inPage = () => {
  const start = Date.now(), timers = new Map(); let now = 0, last = 0;
  // a message is a new task: every promise is settled by then
  const settled = () => new Promise(r => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); r(); }; port2.postMessage(0); });
  const add = (fn, ms, every, args) => { timers.set(++last, { fn: () => fn(...args), at: now + Math.max(0, +ms || 0), every }); return last; };
  Date.now = () => start + now;
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, 0, args);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, Math.max(1, +ms || 0), args);
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };
  window.__pass = async ms => {
    const end = now + ms; await settled();
    for (;;) {
      let id = null; for (const [i, t] of timers) if (t.at <= end && (id === null || t.at < timers.get(id).at)) id = i;   // of two at the same moment, the one set first
      if (id === null) break;
      const t = timers.get(id); timers.delete(id); now = t.at;
      if (t.every) timers.set(id, { ...t, at: now + t.every });
      t.fn(); await settled();
    }
    now = end;
  };
};

exports.install = async b => {
  b.pass = ms => b.ev(`__pass(${ms})`);
  await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(${inPage})()` });
  if (process.env.THROTTLE) await b.cmd("Emulation.setCPUThrottlingRate", { rate: +process.env.THROTTLE });
};
