// Local end-to-end smoke test for camera and MediaPipe lifecycle.
// Run with: node test_gesture_pages.mjs
import { spawn, execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const profile = path.join(root, ".chrome-gesture-cdp-test");
const appPort = 7100;
const debugPort = 9223;
const base = `http://127.0.0.1:${appPort}`;
const children = [];

function launch(command, args) {
  const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  return child;
}

function stopAll() {
  while (children.length) {
    const child = children.pop();
    if (!child.killed && child.exitCode === null) {
      try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); }
      catch { try { child.kill(); } catch {} }
    }
  }
  rmSync(profile, { recursive: true, force: true });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, description, timeout = 35000) {
  const end = Date.now() + timeout;
  let lastError;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) { lastError = error; }
    await sleep(500);
  }
  throw new Error(`Timed out: ${description}${lastError ? ` (${lastError.message})` : ""}`);
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.logs = [];
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result);
      } else if (message.method === "Runtime.consoleAPICalled") {
        const text = message.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ");
        this.logs.push(`${message.params.type}: ${text}`);
      } else if (message.method === "Runtime.exceptionThrown") {
        this.logs.push(`exception: ${message.params.exceptionDetails.text}`);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  close() { this.ws.close(); }
}

async function main() {
  rmSync(profile, { recursive: true, force: true });
  launch(process.execPath, ["dev-server.js", "--host", "127.0.0.1", "--port", String(appPort)]);
  await waitFor(async () => (await fetch(base)).ok, "local static server");

  launch(chrome, [
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-dev-shm-usage",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ]);
  const target = await waitFor(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return targets.find((item) => item.type === "page");
  }, "Chrome debug target");
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  // Block all HTTPS fallback sources to prove that local runtime/model files work.
  await cdp.send("Network.setBlockedURLs", { urls: ["https://*"] });

  await cdp.send("Page.navigate", { url: base + "/" });
  await waitFor(() => cdp.evaluate("typeof gestureReady !== 'undefined' && gestureReady"), "main gesture ready");
  const mainReady = await cdp.evaluate(`({
    status: document.getElementById('gesture-status').textContent,
    ready: gestureReady,
    module: visionBase,
    cameraActive: !!document.getElementById('cam-preview').srcObject
  })`);
  console.log("MAIN_READY", JSON.stringify(mainReady));

  await cdp.evaluate("openPuzzle()");
  await waitFor(() => cdp.evaluate(`(() => {
    const frame = document.getElementById('puzzle-frame');
    const text = frame.contentDocument && frame.contentDocument.getElementById('status');
    return text && (text.textContent.includes('张开手掌') || text.textContent.includes('⚠️'));
  })()`), "puzzle initialization inside iframe");
  const puzzleLifecycle = await cdp.evaluate(`(() => {
    const frame = document.getElementById('puzzle-frame');
    return {
      mainCameraReleased: !document.getElementById('cam-preview').srcObject,
      mainRecognizerReleased: typeof recognizer !== 'undefined' && recognizer === null,
      puzzleStatus: frame.contentDocument.getElementById('status').textContent
    };
  })()`);
  console.log("PUZZLE_LIFECYCLE", JSON.stringify(puzzleLifecycle));

  await cdp.evaluate("closePuzzle()");
  await waitFor(() => cdp.evaluate("gestureReady && !!document.getElementById('cam-preview').srcObject"), "main camera resumed");
  console.log("MAIN_RESUMED", JSON.stringify(await cdp.evaluate(`({
    ready: gestureReady,
    cameraActive: !!document.getElementById('cam-preview').srcObject,
    module: visionBase
  })`)));

  await cdp.send("Page.navigate", { url: base + "/battle/battle.html" });
  await waitFor(() => cdp.evaluate(`document.getElementById('gesture-status').textContent.includes('已就绪') ||
    document.getElementById('gesture-status').textContent.includes('不可用')`), "battle initialization");
  console.log("BATTLE", JSON.stringify(await cdp.evaluate(`({
    status: document.getElementById('gesture-status').textContent,
    cameraActive: !!document.getElementById('cam-preview').srcObject,
    videoState: document.getElementById('cam-preview').readyState
  })`)));

  console.log("BROWSER_LOGS", JSON.stringify(cdp.logs.filter((line) => /error|failed|失败|不可用|exception/i.test(line))));
  cdp.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  stopAll();
});
