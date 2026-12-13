/* SPDX-License-Identifier: MIT */
(() => {
  "use strict";

  const translations = {
    en: {
      subtitle: "Your subscriptions, a fresh start.",
      connecting: "Connecting to this tab…",
      connectingDescription: "Checking the YouTube subscriptions page.",
      wrongPage: "Open your subscriptions",
      wrongPageDescription: "ClearSubs works on YouTube’s All subscriptions page. Open it, then click the ClearSubs icon again.",
      connectionError: "Could not connect",
      connectionErrorDescription: "Refresh the YouTube page and open ClearSubs again.",
      openPage: "Open subscriptions",
      idle: "Ready to scan",
      scanning: "Finding your subscriptions…",
      ready: "Ready to start",
      running: "Removing subscriptions…",
      paused: "Paused",
      stopping: "Stopping…",
      stopped: "Stopped",
      done: "Queue finished",
      verifiedDone: "No subscriptions remaining",
      error: "Stopped — check the message below",
      total: "Found",
      completed: "Removed",
      remaining: "Remaining",
      progress: "Unsubscription progress",
      scan: "Scan subscriptions",
      confirmation: "I want to unsubscribe from every channel in this account.",
      start: "Unsubscribe from all",
      pause: "Pause",
      resume: "Resume",
      stop: "Stop",
      export: "Export channel list & report",
      help: "Keep the YouTube tab open while ClearSubs works; you can close this popup. Start a run in only one tab at a time.",
      privacy: "Local only. No tracking. No extra sign-in.",
      current: "Current channel: ",
      verify: "The queue has finished. Refresh YouTube’s subscription list to confirm no channels remain.",
      verifyButton: "Refresh and verify",
      verifyTimeout: "YouTube took too long to reload. Wait for it to finish, then reopen ClearSubs.",
      verified: "The subscription list is empty. All done.",
      empty: "No active subscriptions were found on the loaded page.",
      stoppedNotice: "The queue has stopped. Completed removals remain in effect.",
      exportError: "No export data was returned. Scan the channel list first.",
      commandError: "The action could not be completed. Please try again.",
      lostConnection: "Connection to the page was lost. Keep YouTube open, refresh if needed, then reopen ClearSubs.",
      unsupported: "This is not YouTube’s subscription management page."
    },
    tr: {
      subtitle: "Aboneliklerinde yeni bir başlangıç.",
      connecting: "Sekmeye bağlanılıyor…",
      connectingDescription: "YouTube abonelik sayfası kontrol ediliyor.",
      wrongPage: "Aboneliklerini aç",
      wrongPageDescription: "ClearSubs, YouTube’un Tüm abonelikler sayfasında çalışır. Sayfayı açtıktan sonra ClearSubs simgesine yeniden tıkla.",
      connectionError: "Bağlantı kurulamadı",
      connectionErrorDescription: "YouTube sayfasını yenileyip ClearSubs’ı yeniden aç.",
      openPage: "Abonelikleri aç",
      idle: "Taramaya hazır",
      scanning: "Abonelikler bulunuyor…",
      ready: "Başlamaya hazır",
      running: "Abonelikler iptal ediliyor…",
      paused: "Duraklatıldı",
      stopping: "Durduruluyor…",
      stopped: "Durduruldu",
      done: "Kuyruk tamamlandı",
      verifiedDone: "Kalan abonelik yok",
      error: "Durdu — aşağıdaki mesajı kontrol et",
      total: "Bulunan",
      completed: "İptal edilen",
      remaining: "Kalan",
      progress: "Abonelik iptali ilerlemesi",
      scan: "Abonelikleri tara",
      confirmation: "Bu hesaptaki tüm kanal aboneliklerini iptal etmek istiyorum.",
      start: "Tüm abonelikleri iptal et",
      pause: "Duraklat",
      resume: "Devam et",
      stop: "Durdur",
      export: "Kanal listesini ve raporu indir",
      help: "ClearSubs çalışırken YouTube sekmesi açık kalsın; bu pencereyi kapatabilirsin. Aynı anda yalnızca bir sekmede çalıştır.",
      privacy: "Yerel çalışır. Takip yapmaz. Ek giriş istemez.",
      current: "İşlenen kanal: ",
      verify: "Kuyruk tamamlandı. Kanal kalmadığını doğrulamak için YouTube abonelik listesini yenile.",
      verifyButton: "Sayfayı yenile ve doğrula",
      verifyTimeout: "YouTube’un yenilenmesi uzun sürdü. Yüklenmesini bekleyip ClearSubs’ı yeniden aç.",
      verified: "Abonelik listesi boş. İşlem tamamlandı.",
      empty: "Yüklenen sayfada aktif abonelik bulunamadı.",
      stoppedNotice: "Kuyruk durduruldu. Tamamlanan iptaller geçerliliğini korur.",
      exportError: "Dışa aktarılacak veri alınamadı. Önce kanal listesini tara.",
      commandError: "İşlem tamamlanamadı. Lütfen yeniden dene.",
      lostConnection: "Sayfayla bağlantı kesildi. YouTube’u açık tut, gerekirse sayfayı yenileyip ClearSubs’ı yeniden aç.",
      unsupported: "Bu sayfa YouTube’un abonelik yönetimi sayfası değil."
    }
  };

  const language = navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
  const words = translations[language];
  const $ = (id) => document.getElementById(id);
  const controls = ["scan", "start", "pause", "resume", "stop", "export"];
  const activePhases = new Set(["scanning", "running", "paused", "stopping"]);
  let tabId = null;
  let state = { phase: "idle", total: 0, completed: 0, remaining: 0, discovered: 0, verified: false };
  let commandPending = false;
  let pollPending = false;
  let disconnected = false;
  let timer = null;
  let transientError = "";
  let previousRunReport = null;
  let previousRunState = null;
  let verificationCheckedAt = null;

  document.documentElement.lang = language;
  try {
    const version = chrome.runtime?.getManifest?.()?.version;
    if (version) {
      $("version").textContent = `v${version}`;
      $("version").hidden = false;
    }
  } catch { /* Keep the version badge hidden if the runtime is unavailable. */ }
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const message = words[element.dataset.i18n];
    if (message) element.textContent = message;
  });
  $("progress").setAttribute("aria-label", words.progress);

  function supportedUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === "www.youtube.com" &&
        url.pathname.replace(/\/+$/, "") === "/feed/channels";
    } catch {
      return false;
    }
  }

  function asCount(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.floor(number) : 0;
  }

  function errorText(value) {
    if (typeof value === "string") return value;
    if (value && typeof value.message === "string") return value.message;
    return value ? words.commandError : "";
  }

  function render() {
    const phase = state.phase || "idle";
    const active = activePhases.has(phase);
    const verified = phase === "done" && state.verified === true;
    const summary = verified && previousRunState ? previousRunState : state;
    const total = asCount(summary.total);
    const completed = asCount(summary.completed);
    const remaining = state.remaining == null ? Math.max(0, total - completed) : asCount(state.remaining);
    const percent = total > 0 ? Math.min(100, Math.round(completed / total * 100)) : 0;

    $("phase").textContent = verified ? words.verifiedDone : (words[phase] || words.idle);
    $("phase-dot").dataset.phase = phase;
    $("total").textContent = phase === "idle" && total === 0 ? "—" : String(total);
    $("completed").textContent = String(completed);
    $("remaining").textContent = phase === "idle" && total === 0 ? "—" : String(remaining);
    $("percent").textContent = total > 0 ? `${percent}%` : "";
    if (phase === "scanning") $("progress").removeAttribute("value");
    else $("progress").value = percent;

    const current = typeof state.current === "string" ? state.current : state.current?.name;
    $("current").textContent = current ? words.current + current : "";
    $("current").title = current || "";
    $("current").hidden = !current;

    let notice = "";
    if (phase === "done") notice = verified ? words.verified : words.verify;
    else if (phase === "ready" && total === 0) notice = words.empty;
    else if (phase === "stopped") notice = words.stoppedNotice;
    $("notice").textContent = notice;
    $("notice").hidden = !notice;
    $("verify").hidden = phase !== "done" || verified;
    $("verify").disabled = commandPending || disconnected;

    const error = transientError || errorText(state.error);
    $("error").textContent = error;
    $("error").hidden = !error;

    $("setup-controls").hidden = active;
    $("run-controls").hidden = !active;
    $("pause").hidden = phase !== "running";
    $("resume").hidden = phase !== "paused";
    $("scan").disabled = commandPending || active || disconnected;
    $("start").disabled = commandPending || phase !== "ready" || disconnected || total === 0 || remaining === 0 || !$("confirmation").checked;
    $("pause").disabled = commandPending || disconnected || phase !== "running";
    $("resume").disabled = commandPending || disconnected || phase !== "paused";
    $("stop").disabled = commandPending || disconnected || !active || phase === "stopping";
    $("export").disabled = commandPending || disconnected || (!previousRunReport && Math.max(total, asCount(state.discovered), completed) === 0);
    $("confirmation").disabled = commandPending || active || disconnected;
  }

  async function message(command, options = {}) {
    const response = await chrome.tabs.sendMessage(tabId, { source: "clearsubs", command, ...options });
    if (!response?.ok) throw new Error(errorText(response?.error) || words.commandError);
    if (response.state) {
      state = response.state;
      if (previousRunReport && !activePhases.has(state.phase)) verificationCheckedAt = new Date().toISOString();
    }
    return response;
  }

  function downloadExport(data) {
    const report = previousRunReport ? {
      ...previousRunReport,
      verification: { ...state, checkedAt: verificationCheckedAt || new Date().toISOString() }
    } : data;
    if (!report) throw new Error(words.exportError);
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `clearsubs-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function runCommand(command, options = {}) {
    if (commandPending || disconnected) return;
    commandPending = true;
    transientError = "";
    render();
    try {
      const response = await message(command, options);
      if (command === "export") {
        downloadExport(response.export);
      }
      if (command === "start" || command === "scan") {
        previousRunReport = null;
        previousRunState = null;
        verificationCheckedAt = null;
      }
      if (command === "scan" || command === "stop") $("confirmation").checked = false;
    } catch (error) {
      transientError = errorText(error) || words.commandError;
    } finally {
      commandPending = false;
      render();
    }
  }

  async function poll() {
    if (pollPending || commandPending || disconnected || tabId == null) return;
    pollPending = true;
    try {
      await message("status");
      render();
    } catch {
      disconnected = true;
      transientError = words.lostConnection;
      clearInterval(timer);
      render();
    } finally {
      pollPending = false;
    }
  }

  function reloadAndWait() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        if (error) reject(error);
        else resolve();
      };
      const onUpdated = (updatedId, change) => {
        if (updatedId === tabId && change.status === "complete") finish();
      };
      const timeout = setTimeout(() => finish(new Error(words.verifyTimeout)), 20000);
      chrome.tabs.onUpdated.addListener(onUpdated);
      chrome.tabs.reload(tabId).catch((error) => finish(error));
    });
  }

  async function verify() {
    if (commandPending || disconnected) return;
    commandPending = true;
    transientError = "";
    clearInterval(timer);
    render();
    try {
      const currentTab = await chrome.tabs.get(tabId);
      if (!supportedUrl(currentTab.url)) throw new Error(words.unsupported);
      if (!previousRunReport) {
        const lastReport = await message("export");
        previousRunReport = lastReport.export || null;
        previousRunState = { ...state };
      }
      await reloadAndWait();
      const refreshedTab = await chrome.tabs.get(tabId);
      if (!supportedUrl(refreshedTab.url)) throw new Error(words.unsupported);
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["dom.js", "content.js"],
        world: "ISOLATED"
      });
      $("confirmation").checked = false;
      await message("scan");
    } catch (error) {
      transientError = errorText(error) || words.commandError;
    } finally {
      commandPending = false;
      render();
      if (!disconnected) timer = setInterval(() => { void poll(); }, 800);
    }
  }

  $("confirmation").addEventListener("change", render);
  $("verify").addEventListener("click", () => { void verify(); });
  controls.forEach((command) => {
    $(command).addEventListener("click", () => {
      if (command === "start" && !$("confirmation").checked) return;
      void runCommand(command, command === "start" ? { confirmed: true } : {});
    });
  });
  $("open-page").addEventListener("click", async () => {
    $("open-page").disabled = true;
    try {
      await chrome.tabs.create({ url: "https://www.youtube.com/feed/channels" });
      window.close();
    } catch {
      $("connect-description").textContent = words.connectionErrorDescription;
      $("open-page").disabled = false;
    }
  });

  async function initialize() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !Number.isInteger(tab.id) || !supportedUrl(tab.url)) {
        $("connect-title").textContent = words.wrongPage;
        $("connect-description").textContent = words.wrongPageDescription;
        $("open-page").hidden = false;
        return;
      }
      tabId = tab.id;
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["dom.js", "content.js"],
        world: "ISOLATED"
      });
      await message("status");
      $("connect-view").hidden = true;
      $("workspace").hidden = false;
      render();
      timer = setInterval(() => { void poll(); }, 800);
    } catch (error) {
      $("connect-title").textContent = words.connectionError;
      $("connect-description").textContent = words.connectionErrorDescription;
      $("connect-description").title = errorText(error);
      $("open-page").hidden = false;
    }
  }

  window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
  void initialize();
})();
