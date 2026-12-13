/* ClearSubs — MIT. Runs in Chrome's isolated content-script world. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = { createController: factory };
  else if (!root.ClearSubsController && root.ClearSubsDOM && root.chrome?.runtime) {
    root.ClearSubsController = factory({ window: root, chrome: root.chrome, dom: root.ClearSubsDOM });
  }
})(typeof window !== 'undefined' ? window : this, function createController(options) {
  'use strict';
  const { window: win, chrome, dom: D, settings = {} } = options;
  const doc = win.document;
  const version = (() => {
    try { return chrome?.runtime?.getManifest?.()?.version || 'unknown'; }
    catch { return 'unknown'; }
  })();
  const config = { poll: 120, stepTimeout: 10000, scanInterval: 750, scanTimeout: 90000, settledRounds: 3, delay: 1800, ...settings };
  const state = { version, phase: 'idle', total: 0, completed: 0, remaining: 0, discovered: 0, current: '', error: '', verified: false };
  let job = null, stopRequested = false, pauseRequested = false, account = null, panel = null;
  let known = new Map(), completed = new Set(), events = [], startedAt = null;
  const tr = (win.navigator.language || '').toLowerCase().startsWith('tr');
  const t = (en, turkish) => tr ? turkish : en;
  class Stopped extends Error {}

  function getState() { return { ...state }; }
  function record(type, channel, message = '') {
    events.push({ at: new Date().toISOString(), type, ...(channel ? { name: channel.name, url: channel.url } : {}), ...(message ? { message } : {}) });
  }
  function update(fields) { Object.assign(state, fields); render(); }
  function ensureContext() {
    if (!D.isSupportedPage(win.location.href)) throw new Error(t('Return to YouTube → All subscriptions, then scan again.', 'YouTube → Tüm abonelikler sayfasına dönüp tekrar tara.'));
    const currentAccount = D.accountKey(doc);
    if (account && currentAccount && currentAccount !== account) throw new Error(t('The YouTube account changed. Scan again before starting.', 'YouTube hesabı değişti. Başlatmadan önce tekrar tara.'));
  }
  function checkStop() { if (stopRequested) throw new Stopped(); }
  const tick = ms => new Promise(resolve => win.setTimeout(resolve, ms));
  async function guard() {
    checkStop(); ensureContext();
    while (pauseRequested) {
      await tick(config.poll);
      checkStop(); ensureContext();
    }
  }
  async function sleep(ms) {
    const end = Date.now() + ms;
    do { await guard(); await tick(Math.min(config.poll, Math.max(1, end - Date.now()))); } while (Date.now() < end);
    await guard();
  }
  async function waitFor(read, message, timeout = config.stepTimeout) {
    let elapsed = 0;
    for (;;) {
      await guard();
      const error = D.hasError(doc);
      if (error) throw new Error(error);
      const result = read();
      if (result) return result;
      // A backgrounded tab can wake after the deadline. Always inspect the
      // fresh DOM once after that wake, with stop/context checks still first.
      if (elapsed >= timeout) throw new Error(message);
      const before = Date.now();
      await tick(config.poll);
      elapsed += Date.now() - before;
    }
  }
  async function click(element, validate = () => true) {
    await guard();
    if (!element?.isConnected || !D.isVisible(element) || element.disabled || element.getAttribute('aria-disabled') === 'true' || !validate()) {
      throw new Error(t('A YouTube control changed. Scan again instead of guessing.', 'YouTube kontrolü değişti. Devam etmek için tekrar tara.'));
    }
    element.click();
  }
  function readRows() {
    const rows = D.listChannels(doc);
    if (rows.some(row => row.subscribed !== true && row.subscribed !== false)) {
      throw new Error(t('An unsupported subscription control was found. No action was taken on it.', 'Desteklenmeyen bir abonelik kontrolü bulundu; bu kanalda işlem yapılmadı.'));
    }
    return rows;
  }
  function collect(rows) {
    for (const row of rows) if (row.subscribed === true && !known.has(row.key)) {
      known.set(row.key, { key: row.key, name: row.name, url: row.url });
    }
    update({ total: known.size, completed: completed.size, remaining: Math.max(0, known.size - completed.size), discovered: rows.length });
  }
  async function settleList() {
    let stable = 0, previous = '', elapsed = 0, sawRows = false;
    while (elapsed < config.scanTimeout) {
      await guard();
      const error = D.hasError(doc);
      if (error) throw new Error(error);
      const rows = readRows();
      collect(rows);
      sawRows ||= rows.length > 0;
      if (D.isEmptyState(doc) && rows.length === 0 && !D.isLoading(doc)) return { rows, empty: true };
      const signature = rows.map(row => row.key + ':' + row.subscribed).join('|');
      const height = doc.scrollingElement?.scrollHeight || doc.documentElement.scrollHeight;
      win.scrollTo({ top: height, behavior: 'instant' });
      const before = Date.now();
      await sleep(config.scanInterval);
      elapsed += Date.now() - before;
      const next = readRows();
      collect(next);
      const nextSignature = next.map(row => row.key + ':' + row.subscribed).join('|');
      const nextHeight = doc.scrollingElement?.scrollHeight || doc.documentElement.scrollHeight;
      const bottom = win.scrollY + win.innerHeight >= nextHeight - 8;
      if (sawRows && signature === nextSignature && previous === nextSignature && height === nextHeight && bottom && !D.isLoading(doc)) stable++;
      else stable = 0;
      previous = nextSignature;
      if (stable >= config.settledRounds) return { rows: next, empty: false };
    }
    throw new Error(t('The full list did not finish loading. Check the connection and scan again.', 'Listenin tamamı yüklenemedi. Bağlantıyı kontrol edip tekrar tara.'));
  }
  function launch(work) {
    job = Promise.resolve().then(work).catch(error => {
      pauseRequested = false;
      if (error instanceof Stopped) update({ phase: 'stopped', current: '', error: '', verified: false });
      else { record('error', null, error.message); update({ phase: 'error', error: error.message, verified: false }); }
    }).finally(() => { job = null; });
  }
  async function scan() {
    const result = await settleList();
    await guard();
    win.scrollTo({ top: 0, behavior: 'instant' });
    if (result.empty) update({ phase: 'done', current: '', total: 0, remaining: 0, verified: true });
    else if (known.size === 0) update({ phase: 'done', current: '', remaining: 0, verified: false });
    else update({ phase: 'ready', current: '', verified: false });
  }
  function visibleDialogs() {
    return Array.from(doc.querySelectorAll('[role="dialog"]')).filter(D.isVisible);
  }
  async function unsubscribe(channel) {
    await guard();
    let row = readRows().find(item => item.key === channel.key);
    if (!row || row.subscribed !== true) throw new Error(t('The list changed after scanning. Scan again.', 'Liste taramadan sonra değişti. Tekrar tara.'));
    if (visibleDialogs().length || D.findUnsubscribeMenu(doc)) throw new Error(t('Close the open YouTube menu or dialog, then scan again.', 'Açık YouTube menüsünü veya penceresini kapatıp tekrar tara.'));
    update({ current: channel.name });
    row.button.scrollIntoView({ block: 'center', behavior: 'instant' });
    await click(row.button, () => {
      const fresh = readRows().find(item => item.key === channel.key);
      return fresh?.subscribed === true && fresh.button === row.button && visibleDialogs().length === 0;
    });
    const stage = await waitFor(() => {
      const dialog = D.findUnsubscribeDialog(doc, channel.name);
      if (dialog) return { dialog };
      const menu = D.findUnsubscribeMenu(doc);
      return menu ? { menu } : null;
    }, t('The unsubscribe menu did not open. No further action was taken.', 'Abonelik iptal menüsü açılmadı; işlem durdu.'));
    if (stage.menu) {
      await guard();
      const menu = D.findUnsubscribeMenu(doc);
      if (!menu || menu !== stage.menu) throw new Error(t('The open menu changed. Scan again.', 'Açık menü değişti. Tekrar tara.'));
      await click(menu, () => D.findUnsubscribeMenu(doc) === menu && !visibleDialogs().length);
    }
    const dialog = stage.dialog || await waitFor(() => D.findUnsubscribeDialog(doc, channel.name), t('The confirmation did not match the channel. Nothing was confirmed.', 'Onay penceresi kanalla eşleşmedi. Onay verilmedi.'));
    await guard();
    if (D.findUnsubscribeDialog(doc, channel.name) !== dialog) throw new Error(t('The confirmation changed before the action.', 'İşlemden önce onay penceresi değişti.'));
    const confirm = D.findConfirmButton(dialog);
    await click(confirm, () => D.findUnsubscribeDialog(doc, channel.name) === dialog && D.findConfirmButton(dialog) === confirm);
    // Do not use disappearance alone as proof: wait for an explicit Subscribe state.
    await waitFor(() => {
      const after = readRows().find(item => item.key === channel.key);
      return after && after.subscribed === false;
    }, t('YouTube did not confirm the new subscription state. Refresh and check before retrying.', 'YouTube yeni abonelik durumunu doğrulamadı. Yenileyip kontrol et.'));
    // Allow a server rejection to become visible before counting the result.
    await sleep(Math.min(600, config.delay));
    const after = readRows().find(item => item.key === channel.key);
    const error = D.hasError(doc);
    if (error || !after || after.subscribed !== false) throw new Error(error || t('The subscription state changed back. Stopped.', 'Abonelik durumu geri döndü. İşlem durdu.'));
    completed.add(channel.key);
    record('unsubscribed', channel);
    update({ completed: completed.size, remaining: known.size - completed.size });
    await sleep(config.delay);
  }
  async function run() {
    for (;;) {
      await guard();
      const next = Array.from(known.values()).find(item => !completed.has(item.key));
      if (next) { await unsubscribe(next); continue; }
      const result = await settleList();
      await guard();
      const remaining = result.rows.filter(row => row.subscribed === true);
      if (remaining.some(row => completed.has(row.key))) throw new Error(t('A processed channel is still subscribed. Refresh and scan again.', 'İşlenen bir kanalda abonelik hâlâ aktif. Yenileyip tekrar tara.'));
      if (remaining.length) continue;
      // In-page completion is provisional. The popup offers a fresh-page verification.
      update({ phase: 'done', remaining: 0, current: '', verified: false });
      record('queue-finished', null);
      win.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
  }
  function handle(message) {
    if (!message || message.source !== 'clearsubs') return { ok: false, error: 'Unknown message.' };
    const command = message.command;
    try {
      if (command === 'status') return { ok: true, state: getState() };
      if (command === 'export') return { ok: true, state: getState(), export: { format: 'clearsubs-report-v1', version, exportedAt: new Date().toISOString(), startedAt, state: getState(), channels: Array.from(known.values()), events: [...events] } };
      if (command === 'stop') {
        stopRequested = true; pauseRequested = false;
        update({ phase: job ? 'stopping' : 'stopped', verified: false });
        return { ok: true, state: getState() };
      }
      if (command === 'scan') {
        if (!D.isSupportedPage(win.location.href)) throw new Error(t('Open YouTube → All subscriptions first.', 'Önce YouTube → Tüm abonelikler sayfasını aç.'));
      } else ensureContext();
      if (command === 'pause') {
        if (!job || state.phase !== 'running') throw new Error(t('There is no running unsubscribe operation.', 'Çalışan iptal işlemi yok.'));
        pauseRequested = true; update({ phase: 'paused' });
      } else if (command === 'resume') {
        if (!job || !pauseRequested) throw new Error(t('There is no paused operation.', 'Duraklatılmış işlem yok.'));
        pauseRequested = false; update({ phase: 'running' });
      } else if (command === 'scan') {
        if (job) throw new Error(t('Stop the current operation before scanning again.', 'Tekrar taramadan önce mevcut işlemi durdur.'));
        stopRequested = false; pauseRequested = false; account = D.accountKey(doc);
        known = new Map(); completed = new Set(); events = []; startedAt = null;
        mount(); update({ phase: 'scanning', total: 0, completed: 0, remaining: 0, discovered: 0, current: '', error: '', verified: false });
        launch(scan);
      } else if (command === 'start') {
        if (message.confirmed !== true || state.phase !== 'ready' || job) throw new Error(t('Scan first and confirm removal of all channel subscriptions.', 'Önce tara ve tüm kanal aboneliklerinin iptalini onayla.'));
        stopRequested = false; pauseRequested = false; startedAt = new Date().toISOString();
        mount(); update({ phase: 'running', error: '', verified: false });
        launch(run);
      } else throw new Error('Unknown command.');
      return { ok: true, state: getState() };
    } catch (error) { return { ok: false, error: error.message, state: getState() }; }
  }
  function mount() {
    if (panel) return;
    const host = doc.createElement('div');
    host.id = 'clearsubs-panel';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `<style>:host{all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647}section{font:13px/1.5 system-ui,sans-serif;width:270px;padding:17px;color:#eef2ff;background:#171c2b;border:1px solid #3a435b;border-radius:14px;box-shadow:0 8px 40px #0006}header{font-weight:750;font-size:16px;margin-bottom:8px}p{margin:5px 0;overflow-wrap:anywhere}progress{width:100%;height:7px;accent-color:#93c5fd;margin:9px 0}button{font:inherit;border:1px solid #60708d;border-radius:7px;padding:6px 10px;background:#28334d;color:#fff;cursor:pointer}button:disabled{opacity:.4;cursor:default}nav{display:flex;gap:8px;margin-top:8px}.quiet{color:#b6c3df;font-size:12px}</style><section aria-label="ClearSubs"><header>ClearSubs</header><p id="phase" role="status" aria-live="polite"></p><p id="current"></p><progress max="1" value="0"></progress><p id="count" class="quiet"></p><nav><button id="pause"></button><button id="stop"></button><button id="hide"></button></nav></section>`;
    panel = { host, shadow };
    shadow.querySelector('header').textContent = version === 'unknown' ? 'ClearSubs' : `ClearSubs · v${version}`;
    shadow.getElementById('pause').addEventListener('click', () => handle({ source: 'clearsubs', command: state.phase === 'paused' ? 'resume' : 'pause' }));
    shadow.getElementById('stop').addEventListener('click', () => handle({ source: 'clearsubs', command: 'stop' }));
    shadow.getElementById('hide').addEventListener('click', () => { if (job) return; host.remove(); panel = null; });
    doc.documentElement.appendChild(host);
    render();
  }
  function render() {
    if (!panel) return;
    const labels = {
      idle: t('Ready to scan', 'Taramaya hazır'), scanning: t('Loading subscriptions…', 'Abonelikler yükleniyor…'), ready: t('Review the scan in the extension', 'Taramayı eklentide incele'),
      running: t('Unsubscribing…', 'Abonelikler iptal ediliyor…'), paused: t('Paused', 'Duraklatıldı'), stopping: t('Stopping…', 'Durduruluyor…'), stopped: t('Stopped', 'Durduruldu'),
      done: state.verified ? t('YouTube shows no subscriptions', 'YouTube’da abonelik kalmadı') : t('Queue finished. Refresh and verify.', 'Sıra tamamlandı. Yenile ve doğrula.'), error: t('Stopped: check the extension', 'İşlem durdu: eklentiyi kontrol et')
    };
    const s = panel.shadow;
    s.getElementById('phase').textContent = labels[state.phase] || state.phase;
    s.getElementById('current').textContent = state.error || state.current;
    s.getElementById('count').textContent = `${state.completed} / ${state.total} · ${state.remaining} ${t('remaining', 'kaldı')}`;
    s.querySelector('progress').max = Math.max(1, state.total);
    s.querySelector('progress').value = state.completed;
    const pause = s.getElementById('pause');
    pause.textContent = state.phase === 'paused' ? t('Resume', 'Devam') : t('Pause', 'Duraklat');
    pause.disabled = !['running', 'paused'].includes(state.phase);
    s.getElementById('stop').textContent = t('Stop', 'Durdur');
    s.getElementById('stop').disabled = !['running', 'paused', 'scanning'].includes(state.phase);
    s.getElementById('hide').textContent = t('Close', 'Kapat');
    s.getElementById('hide').disabled = ['running', 'paused', 'scanning', 'stopping'].includes(state.phase);
  }
  const listener = (message, sender, sendResponse) => {
    if (message?.source !== 'clearsubs' || sender.id !== chrome.runtime.id) return false;
    sendResponse(handle(message));
    return false;
  };
  chrome.runtime.onMessage.addListener(listener);
  const onNavigate = () => { if (job) { stopRequested = true; pauseRequested = false; update({ phase: 'stopping', verified: false }); } };
  win.addEventListener('yt-navigate-start', onNavigate);
  win.addEventListener('pagehide', onNavigate);
  return { handle, getState, whenIdle: () => job || Promise.resolve(), destroy() { stopRequested = true; pauseRequested = false; panel?.host.remove(); panel = null; chrome.runtime.onMessage.removeListener(listener); win.removeEventListener('yt-navigate-start', onNavigate); win.removeEventListener('pagehide', onNavigate); } };
});
