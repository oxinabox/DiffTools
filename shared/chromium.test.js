// Every browser this repo starts draws in software. $CHROMIUM is a stub here that writes its arguments down, so no browser runs.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process");
const root = path.join(__dirname, ".."), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "chromium-test-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const stub = path.join(tmp, "stub.sh");
fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s\\n' "$@" >"$SEEN.part" && mv "$SEEN.part" "$SEEN"\n`, { mode: 0o755 });

const SOFTWARE = ["--headless", "--disable-gpu", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-rasterization", "--disable-accelerated-video-decode"];
const starters = {
  "chromium.sh": ["shared/chromium.sh", "--dump-dom", "about:blank"],
  "cdp.js": ["node", "AntiqueSteps/tests/picker.js", "none.html", "library", "Library"],
  "keys.js": ["node", "AntiqueSteps/tests/keys.js", "none.html"],
  "Diffagram's --png": ["python3", "Diffagram/build.py", "Diffagram/example/spec.json", path.join(tmp, "a.svg"), "--png", path.join(tmp, "a.png")],
};
for (const [name, [command, ...args]] of Object.entries(starters)) test(`${name} asks for software drawing`, async () => {
  const seen = path.join(tmp, name.replace(/\W/g, ""));
  const child = spawn(command, args, { cwd: root, stdio: "ignore", env: { ...process.env, CHROMIUM: stub, SEEN: seen } });
  try {
    for (let i = 0; i < 200 && !fs.existsSync(seen); i++) await new Promise(r => setTimeout(r, 50));
    assert.ok(fs.existsSync(seen), "it started $CHROMIUM");
    const got = fs.readFileSync(seen, "utf8").split("\n");
    assert.deepEqual(SOFTWARE.filter(f => !got.includes(f)), [], "missing flags");
    if (name === "chromium.sh") assert.deepEqual(got.slice(0, 2), ["--dump-dom", "about:blank"], "the caller's arguments are passed on");
  } finally { child.kill(); }
});

const script = dir => fs.readFileSync(path.join(root, dir, "check.sh"), "utf8");
test("the check scripts start their browser through chromium.sh", () => {
  for (const dir of ["AntiqueSteps", "BrightFlow"]) assert.doesNotMatch(script(dir), /chromium\}" +-/, dir);
});

test("Diffagram's check script needs nothing outside its folder, and gives every browser the flags itself", () => {
  assert.doesNotMatch(script("Diffagram"), /\.\.\/shared/);
  const starts = script("Diffagram").replaceAll("\\\n", "").split("\n").filter(l => /chromium\}" +-/.test(l));
  assert.ok(starts.length, "it starts a browser");
  for (const line of starts) assert.deepEqual(SOFTWARE.filter(f => !line.split(/\s+/).includes(f)), [], "missing flags");
});
