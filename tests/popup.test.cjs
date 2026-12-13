/* SPDX-License-Identifier: MIT */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "extension/popup.html"), "utf8");
const source = fs.readFileSync(path.join(root, "extension/popup.js"), "utf8");
const baseline = {
  phase: "ready", total: 3, completed: 0, remaining: 3,
  current: "", error: "", discovered: 3, verified: false
};

async function settle() {
  // Let the popup's promise chain complete without any real browser timers.
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
}

async function fixture(options = {}) {
  const dom = new JSDOM(html, { url: "https://extension.test/popup.html", runScripts: "outside-only" });
  const { window } = dom;
  Object.defineProperty(window.navigator, "language", { value: options.language || "en-US" });
  let currentState = { ...baseline, ...options.state };
  let currentUrl = options.url || "https://www.youtube.com/feed/channels";
  let failMessages = false;
  let exportData = options.exportData || { channels: [{ name: "Example channel", url: "https://www.youtube.com/@example" }] };
  const messages = [];
  const injections = [];
  const downloads = [];
  const reloads = [];
  const opened = [];
  const listeners = new Set();
  const intervals = new Map();
  const timeouts = new Map();
  let timerCounter = 0;
  let lastBlob;
  let deferCommand = null;

  window.setInterval = (callback) => { const id = ++timerCounter; intervals.set(id, callback); return id; };
  window.clearInterval = (id) => intervals.delete(id);
  window.setTimeout = (callback) => { const id = ++timerCounter; timeouts.set(id, callback); return id; };
  window.clearTimeout = (id) => timeouts.delete(id);
  window.URL.createObjectURL = (blob) => { lastBlob = blob; return "blob:clearsubs-test"; };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () {
    downloads.push({ filename: this.download, href: this.href, blob: lastBlob });
  };
  window.chrome = {
    scripting: {
      async executeScript(request) { injections.push(request); return []; }
    },
    tabs: {
      async query() { return [{ id: 7, url: currentUrl }]; },
      async get(id) { assert.equal(id, 7); return { id, url: currentUrl, status: "complete" }; },
      async create(request) { opened.push(request); return { id: 8 }; },
      async reload(id) {
        reloads.push(id);
        currentState = { phase: "idle", total: 0, completed: 0, remaining: 0, discovered: 0, verified: false };
        exportData = { channels: [] };
        for (const listener of listeners) listener(id, { status: "complete" });
      },
      onUpdated: {
        addListener(listener) { listeners.add(listener); },
        removeListener(listener) { listeners.delete(listener); }
      },
      async sendMessage(id, payload) {
        assert.equal(id, 7);
        if (failMessages) throw new Error("Disconnected");
        messages.push(payload);
        if (deferCommand?.command === payload.command) await deferCommand.promise;
        if (payload.command === "start") currentState = { ...currentState, phase: "running" };
        if (payload.command === "scan") currentState = { ...currentState, phase: "scanning" };
        if (payload.command === "pause") currentState = { ...currentState, phase: "paused" };
        if (payload.command === "resume") currentState = { ...currentState, phase: "running" };
        if (payload.command === "stop") currentState = { ...currentState, phase: "stopped" };
        return { ok: true, state: { ...currentState }, ...(payload.command === "export" ? { export: exportData } : {}) };
      }
    }
  };
  window.eval(source);
  await settle();
  return {
    window, document: window.document, messages, injections, downloads, reloads, opened, listeners,
    get: (id) => window.document.getElementById(id),
    setState(next) { currentState = { ...currentState, ...next }; },
    setExport(next) { exportData = next; },
    setUrl(next) { currentUrl = next; },
    failMessages() { failMessages = true; },
    defer(command) {
      let release;
      const promise = new Promise((resolve) => { release = resolve; });
      deferCommand = { command, promise };
      return () => { deferCommand = null; release(); };
    },
    async poll() { for (const callback of [...intervals.values()]) callback(); await settle(); },
    async click(id) { window.document.getElementById(id).click(); await settle(); },
    check() {
      const element = window.document.getElementById("confirmation");
      element.checked = true;
      element.dispatchEvent(new window.Event("change"));
    },
    close() { window.close(); }
  };
}

test("injection is restricted to the HTTPS YouTube subscription-management page", async (t) => {
  for (const url of [
    "https://www.youtube.com/feed/channels", "https://www.youtube.com/feed/channels/?view=all"
  ]) {
    await t.test(url, async () => {
      const f = await fixture({ url });
      assert.equal(f.injections.length, 1);
      assert.deepEqual(Array.from(f.injections[0].files), ["dom.js", "content.js"]);
      assert.equal(f.injections[0].world, "ISOLATED");
      assert.equal(f.get("workspace").hidden, false);
      f.close();
    });
  }
  for (const url of [
    "https://www.youtube.com/watch?v=example", "https://www.youtube.com.evil.test/feed/channels",
    "http://www.youtube.com/feed/channels", "chrome://extensions", "https://www.youtube.com/feed/channels-extra"
  ]) {
    await t.test(url, async () => {
      const f = await fixture({ url });
      assert.equal(f.injections.length, 0);
      assert.equal(f.messages.length, 0);
      assert.equal(f.get("open-page").hidden, false);
      assert.equal(f.get("workspace").hidden, true);
      f.close();
    });
  }
});

test("opening or scanning the popup never starts an unsubscription without confirmation", async () => {
  const f = await fixture({ language: "tr-TR" });
  assert.equal(f.document.documentElement.lang, "tr");
  assert.equal(f.get("start").disabled, true);
  await f.click("start");
  assert.equal(f.messages.filter((message) => message.command === "start").length, 0);
  await f.click("scan");
  assert.equal(f.messages.at(-1).command, "scan");
  assert.equal(f.get("setup-controls").hidden, true);
  assert.equal(f.get("stop").disabled, false);
  await f.click("stop");
  f.check();
  assert.equal(f.get("start").disabled, true);
  await f.click("scan");
  f.setState({ phase: "ready" });
  await f.poll();
  f.check();
  await f.click("start");
  const start = f.messages.find((message) => message.command === "start");
  assert.equal(start.source, "clearsubs");
  assert.equal(start.confirmed, true);
  assert.equal(f.get("run-controls").hidden, false);
  f.close();
});

test("pause, resume, and stop operate on an existing run without requiring another confirmation", async () => {
  const f = await fixture({ state: { phase: "running", completed: 1, remaining: 2 } });
  assert.equal(f.get("confirmation").checked, false);
  await f.click("pause");
  assert.equal(f.get("resume").hidden, false);
  await f.click("resume");
  assert.equal(f.get("pause").hidden, false);
  await f.click("stop");
  assert.match(f.get("phase").textContent, /Stopped/);
  assert.equal(f.get("completed").textContent, "1");
  assert.equal(f.messages.some((message) => message.command === "start"), false);
  f.close();
});

test("a delayed start response cannot cause duplicate start requests", async () => {
  const f = await fixture();
  f.check();
  const release = f.defer("start");
  f.get("start").click();
  await settle();
  assert.equal(f.get("start").disabled, true);
  f.get("start").click();
  assert.equal(f.messages.filter((message) => message.command === "start").length, 1);
  release();
  await settle();
  assert.equal(f.get("stop").disabled, false);
  await f.click("stop");
  assert.equal(f.messages.at(-1).command, "stop");
  f.close();
});

test("unverified completion does not claim success; refresh preserves the report while rechecking", async () => {
  const originalReport = { channels: [{ name: "Synthetic channel", url: "https://www.youtube.com/@synthetic" }], completed: 3 };
  const f = await fixture({
    state: { phase: "done", completed: 3, remaining: 0, verified: false }, exportData: originalReport
  });
  assert.equal(f.get("phase").textContent, "Queue finished");
  assert.equal(f.get("verify").hidden, false);
  assert.match(f.get("notice").textContent, /Refresh/);
  await f.click("verify");
  assert.deepEqual(f.reloads, [7]);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.injections.length, 2);
  assert.equal(f.messages.at(-1).command, "scan");
  f.setState({ phase: "done", total: 0, remaining: 0, completed: 0, verified: true });
  await f.poll();
  assert.equal(f.get("phase").textContent, "No subscriptions remaining");
  assert.equal(f.get("verify").hidden, true);
  assert.equal(f.get("completed").textContent, "3");
  await f.click("export");
  assert.equal(f.downloads.length, 1);
  const reader = new f.window.FileReader();
  const result = new Promise((resolve, reject) => { reader.onload = () => resolve(reader.result); reader.onerror = reject; });
  reader.readAsText(f.downloads[0].blob);
  const report = JSON.parse(await result);
  assert.deepEqual(report.channels, originalReport.channels);
  assert.equal(report.verification.verified, true);
  assert.equal(report.verification.phase, "done");
  assert.ok(report.verification.checkedAt);
  assert.match(f.downloads[0].filename, /^clearsubs-report-\d{4}-\d{2}-\d{2}\.json$/);
  f.close();
});

test("refresh checks the current tab URL again before touching it", async () => {
  const f = await fixture({ state: { phase: "done", completed: 3, remaining: 0, verified: false } });
  f.setUrl("https://example.test/");
  await f.click("verify");
  assert.equal(f.reloads.length, 0);
  assert.equal(f.get("error").hidden, false);
  assert.match(f.get("error").textContent, /not YouTube/);
  f.close();
});

test("an explicit new scan clears the report cached for a previous verification", async () => {
  const f = await fixture({
    state: { phase: "done", completed: 3, remaining: 0, verified: false },
    exportData: { channels: [{ name: "Old channel" }], completed: 3 }
  });
  await f.click("verify");
  f.setState({ phase: "done", total: 0, remaining: 0, completed: 0, verified: true });
  await f.poll();
  await f.click("scan");
  f.setState({ phase: "ready", total: 1, remaining: 1, completed: 0, discovered: 1, verified: false });
  f.setExport({ channels: [{ name: "New channel" }], completed: 0 });
  await f.poll();
  await f.click("export");
  const reader = new f.window.FileReader();
  const result = new Promise((resolve, reject) => { reader.onload = () => resolve(reader.result); reader.onerror = reject; });
  reader.readAsText(f.downloads.at(-1).blob);
  const report = JSON.parse(await result);
  assert.deepEqual(report.channels, [{ name: "New channel" }]);
  assert.equal(report.verification, undefined);
  f.close();
});

test("page text is rendered as text and a lost connection disables action buttons", async () => {
  const payload = '<img src=x onerror="alert(1)">';
  const f = await fixture({ state: { phase: "error", current: payload, error: payload } });
  assert.equal(f.get("error").textContent, payload);
  assert.equal(f.get("current").querySelector("img"), null);
  assert.equal(f.get("error").querySelector("img"), null);
  f.failMessages();
  await f.poll();
  assert.equal(f.get("start").disabled, true);
  assert.equal(f.get("scan").disabled, true);
  assert.match(f.get("error").textContent, /Connection to the page was lost/);
  f.close();
});
