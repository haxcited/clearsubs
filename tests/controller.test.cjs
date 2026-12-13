const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const DOM = require('../extension/dom.js');
const { createController } = require('../extension/content.js');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(predicate, timeout = 1500) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Test timed out waiting for a state transition.');
    await delay(3);
  }
}

function harness(t, options = {}) {
  const page = new JSDOM('<!doctype html><html><body><nav><a id="account" href="/@fixture-account">Your channel</a></nav><main></main></body></html>', {
    url: 'https://www.youtube.com/feed/channels', pretendToBeVisual: true
  });
  const win = page.window;
  const doc = win.document;
  win.Element.prototype.getClientRects = function () {
    return this.isConnected ? [{ x: 0, y: 0, width: 200, height: 40 }] : [];
  };
  win.Element.prototype.scrollIntoView = function () {};
  let y = 0;
  Object.defineProperty(win, 'scrollY', { get: () => y });
  Object.defineProperty(doc.documentElement, 'scrollHeight', {
    get: () => 1000 + doc.querySelectorAll('ytd-channel-renderer').length * 300
  });
  const listeners = new Set();
  const chrome = { runtime: {
    id: 'clearsubs-test-extension',
    onMessage: { addListener(fn) { listeners.add(fn); }, removeListener(fn) { listeners.delete(fn); } }
  } };
  const h = { win, doc, chrome, listeners, actions: [], rows: new Map(), onMenu: null, onDialog: null, onConfirm: null, onScroll: null };
  win.scrollTo = function (value) {
    const top = typeof value === 'object' ? value.top : 0;
    y = Math.max(0, Math.min(top || 0, doc.documentElement.scrollHeight - win.innerHeight));
    h.onScroll?.(top || 0);
  };

  h.setSubscribed = function (name, value) {
    const item = h.rows.get(name);
    item.button.textContent = value ? 'Subscribed' : 'Subscribe';
    item.button.setAttribute('aria-label', value
      ? 'Current setting is personalized notifications. Tap to change your notification setting for ' + name
      : 'Subscribe to ' + name + '.');
    item.renderer.toggleAttribute('subscribed', value);
  };
  h.addChannel = function (name, isSubscribed = true) {
    const row = doc.createElement('ytd-channel-renderer');
    const link = doc.createElement('a');
    link.setAttribute('href', '/@fixture-' + (h.rows.size + 1));
    const title = doc.createElement('ytd-channel-name');
    title.id = 'channel-title';
    const text = doc.createElement('yt-formatted-string');
    text.id = 'text'; text.textContent = name;
    title.append(text);
    const renderer = doc.createElement('ytd-subscribe-button-renderer');
    const button = doc.createElement('button');
    renderer.append(button);
    row.append(link, title, renderer);
    doc.querySelector('main').append(row);
    h.rows.set(name, { row, renderer, button });
    h.setSubscribed(name, isSubscribed);
    button.addEventListener('click', () => {
      if (button.textContent === 'Subscribe') {
        h.actions.push('RESUBSCRIBE:' + name);
        h.setSubscribed(name, true);
        return;
      }
      h.actions.push('open:' + name);
      const menu = doc.createElement('ytd-menu-popup-renderer');
      menu.setAttribute('role', 'menu');
      const outer = doc.createElement('ytd-menu-service-item-renderer');
      outer.setAttribute('role', 'menuitem');
      const leaf = doc.createElement('tp-yt-paper-item');
      leaf.setAttribute('role', 'menuitem'); leaf.textContent = 'Unsubscribe';
      outer.append(leaf); menu.append(outer); doc.body.append(menu);
      leaf.addEventListener('click', () => {
        h.actions.push('menu:' + name); menu.remove();
        const modal = doc.createElement('tp-yt-paper-dialog');
        modal.setAttribute('role', 'dialog');
        const prompt = doc.createElement('div');
        prompt.textContent = 'Unsubscribe from ' + (options.wrongDialogName || name) + '?';
        const cancel = doc.createElement('button'); cancel.textContent = 'Cancel';
        const confirm = doc.createElement('button'); confirm.textContent = 'Unsubscribe';
        modal.append(prompt, cancel, confirm); doc.body.append(modal);
        cancel.addEventListener('click', () => modal.remove());
        confirm.addEventListener('click', () => {
          h.actions.push('confirm:' + name);
          if (options.removeRowOnConfirm) row.remove();
          else h.setSubscribed(name, false);
          modal.remove();
          h.onConfirm?.(name);
        });
        h.onDialog?.(name);
      });
      h.onMenu?.(name);
    });
    return h.rows.get(name);
  };
  for (const item of options.channels || []) {
    if (typeof item === 'string') h.addChannel(item);
    else h.addChannel(item.name, item.subscribed);
  }
  if (options.emptyState) {
    const empty = doc.createElement('ytd-message-renderer');
    empty.textContent = "You haven't subscribed to any channels yet.";
    doc.querySelector('main').append(empty);
  }
  h.controller = createController({ window: win, chrome, dom: options.dom || DOM, settings: {
    poll: 2, stepTimeout: 180, scanInterval: 3, scanTimeout: 1200, settledRounds: 1, delay: 3,
    ...options.settings
  } });
  h.command = (command, extra = {}) => h.controller.handle({ source: 'clearsubs', command, ...extra });
  h.scan = async () => { assert.equal(h.command('scan').ok, true); await h.controller.whenIdle(); };
  h.start = async () => { assert.equal(h.command('start', { confirmed: true }).ok, true); await h.controller.whenIdle(); };
  t.after(async () => {
    h.controller.destroy();
    await h.controller.whenIdle();
    win.close();
  });
  return h;
}

test('scan is read-only and start requires both a ready scan and explicit confirmation', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  assert.equal(h.command('start', { confirmed: true }).ok, false);
  await h.scan();
  assert.equal(h.controller.getState().phase, 'ready');
  assert.equal(h.controller.getState().total, 1);
  assert.deepEqual(h.actions, []);
  assert.equal(h.command('start').ok, false);
  assert.equal(h.command('start', { confirmed: false }).ok, false);
  assert.equal(h.controller.getState().phase, 'ready');
  assert.deepEqual(h.actions, []);
});

test('removes channels sequentially and never clicks a Subscribe control', async t => {
  const h = harness(t, { channels: ['Fixture Alpha', { name: 'Already Removed', subscribed: false }, 'Fixture Beta'] });
  await h.scan(); await h.start();
  assert.deepEqual(h.actions, [
    'open:Fixture Alpha', 'menu:Fixture Alpha', 'confirm:Fixture Alpha',
    'open:Fixture Beta', 'menu:Fixture Beta', 'confirm:Fixture Beta'
  ]);
  const state = h.controller.getState();
  assert.equal(state.phase, 'done');
  assert.equal(state.total, 2); assert.equal(state.completed, 2); assert.equal(state.remaining, 0);
  assert.equal(state.verified, false, 'UI queue completion alone is not persisted-state verification');
  const exported = h.command('export').export;
  assert.equal(exported.channels.length, 2);
  assert.equal(exported.events.filter(event => event.type === 'unsubscribed').length, 2);
});

test('finishes a 24-channel queue with trailing whitespace in the ninth and later channel names', async t => {
  const names = Array.from({ length: 24 }, (_, index) => 'Synthetic Academy ' + String(index + 1).padStart(2, '0'));
  names[8] += ' ';
  names[12] += '\u00a0';
  names[18] += '\n';
  const h = harness(t, { channels: names, settings: { scanTimeout: 5000 } });
  await h.scan();
  assert.equal(h.controller.getState().phase, 'ready');
  assert.equal(h.controller.getState().total, 24);
  await h.start();
  const state = h.controller.getState();
  assert.equal(state.phase, 'done', state.error);
  assert.equal(state.completed, 24);
  assert.equal(state.remaining, 0);
  assert.equal(state.verified, false, 'the completed queue still requires fresh-page verification');
  assert.deepEqual(h.actions.filter(action => action.startsWith('confirm:')), names.map(name => 'confirm:' + name));
  assert.equal(h.actions.some(action => action.startsWith('RESUBSCRIBE:')), false);
});

test('stop when the confirmation opens prevents the confirmation click', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  h.onDialog = () => h.command('stop');
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'stopped');
  assert.equal(h.controller.getState().completed, 0);
  assert.deepEqual(h.actions, ['open:Fixture Alpha', 'menu:Fixture Alpha']);
  assert.equal(h.rows.get('Fixture Alpha').button.textContent, 'Subscribed');
});

test('pause prevents further actions until resume, then continues the same channel', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  h.onDialog = () => h.command('pause');
  await h.scan();
  assert.equal(h.command('start', { confirmed: true }).ok, true);
  await until(() => h.controller.getState().phase === 'paused');
  await delay(35);
  assert.deepEqual(h.actions, ['open:Fixture Alpha', 'menu:Fixture Alpha']);
  assert.equal(h.command('resume').ok, true);
  await h.controller.whenIdle();
  assert.equal(h.controller.getState().completed, 1);
  assert.equal(h.controller.getState().phase, 'done');
});

test('revalidates a reused confirmation element after pausing immediately before its click', async t => {
  let h;
  let trapped = false;
  let originalConfirm;
  // findUnsubscribeDialog uses its private helper; this override traps only the
  // controller's final selection of the button, immediately before click.guard.
  const dom = { ...DOM, findConfirmButton(dialog) {
    const button = DOM.findConfirmButton(dialog);
    if (button && !trapped) {
      trapped = true; originalConfirm = button;
      assert.equal(h.command('pause').ok, true);
    }
    return button;
  } };
  h = harness(t, { channels: ['Fixture Alpha'], dom });
  await h.scan();
  assert.equal(h.command('start', { confirmed: true }).ok, true);
  await until(() => h.controller.getState().phase === 'paused');
  const modal = h.doc.querySelector('[role="dialog"]');
  modal.querySelector('div').textContent = 'Unsubscribe from Fixture Beta?';
  assert.equal(DOM.findConfirmButton(modal), originalConfirm, 'the old button stays connected and enabled');
  assert.equal(h.command('resume').ok, true);
  await h.controller.whenIdle();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /control changed/i);
  assert.equal(h.controller.getState().completed, 0);
  assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
  assert.equal(h.rows.get('Fixture Alpha').button.textContent, 'Subscribed');
});

test('a confirmation naming another channel is never accepted', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'], wrongDialogName: 'Fixture Alpha Extra' });
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /confirmation did not match/i);
  assert.equal(h.controller.getState().completed, 0);
  assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
});

test('a delayed poll performs a fresh guarded read before reporting a timeout', async t => {
  for (const stopDuringDelay of [false, true]) {
    await t.test(stopDuringDelay ? 'stop during the delay still prevents confirmation' : 'a ready matching dialog is accepted after the delayed tick', async child => {
      const h = harness(child, { channels: ['Fixture Alpha'], settings: { poll: 2, stepTimeout: 5 } });
      const nativeTimer = h.win.setTimeout.bind(h.win);
      let delayOnePoll = false;
      let delayedPolls = 0;
      h.win.setTimeout = (callback, ms, ...args) => {
        if (delayOnePoll && ms === 2) {
          delayOnePoll = false; delayedPolls++;
          return nativeTimer(callback, 25, ...args);
        }
        return nativeTimer(callback, ms, ...args);
      };
      h.onDialog = () => {
        const modal = h.doc.querySelector('[role="dialog"]');
        modal.remove();
        delayOnePoll = true;
        // The site renders its correct dialog before a throttled poll returns.
        // Use the host timer so only the controller's one poll is delayed.
        setTimeout(() => {
          h.doc.body.append(modal);
          if (stopDuringDelay) h.command('stop');
        }, 3);
      };
      await h.scan(); await h.start();
      assert.equal(delayedPolls, 1, 'the test must exercise a poll beyond its timeout');
      if (stopDuringDelay) {
        assert.equal(h.controller.getState().phase, 'stopped');
        assert.equal(h.controller.getState().completed, 0);
        assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
      } else {
        assert.equal(h.controller.getState().phase, 'done');
        assert.equal(h.controller.getState().completed, 1);
        assert.equal(h.actions.filter(action => action.startsWith('confirm:')).length, 1);
      }
    });
  }
});

test('row disappearance after confirmation is not counted as successful removal', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'], removeRowOnConfirm: true });
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /did not confirm the new subscription state/i);
  assert.equal(h.controller.getState().completed, 0);
  assert.equal(h.controller.getState().verified, false);
});

test('a server error after confirmation stops before the next channel', async t => {
  const h = harness(t, { channels: ['Fixture Alpha', 'Fixture Beta'] });
  h.onConfirm = () => {
    const alert = h.doc.createElement('div');
    alert.setAttribute('role', 'alert'); alert.textContent = 'Something went wrong. Try again.';
    h.doc.body.append(alert);
  };
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /Something went wrong/);
  assert.equal(h.controller.getState().completed, 0);
  assert.equal(h.actions.includes('open:Fixture Beta'), false);
});

test('an optimistic state that reverts before acceptance is not counted', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'], settings: { delay: 45 } });
  h.onConfirm = name => h.win.setTimeout(() => h.setSubscribed(name, true), 5);
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.equal(h.controller.getState().completed, 0);
  assert.match(h.controller.getState().error, /changed back/i);
});

test('an empty DOM without an explicit empty-state signal cannot be verified', async t => {
  const h = harness(t, { settings: { scanTimeout: 55 } });
  await h.scan();
  assert.equal(h.controller.getState().phase, 'error');
  assert.equal(h.controller.getState().verified, false);
  assert.deepEqual(h.actions, []);
});

test('a visible explicit empty-state signal verifies an empty account', async t => {
  const h = harness(t, { emptyState: true });
  await h.scan();
  assert.equal(h.controller.getState().phase, 'done');
  assert.equal(h.controller.getState().verified, true);
  assert.equal(h.controller.getState().remaining, 0);
  assert.deepEqual(h.actions, []);
});

test('lazy-loaded channels discovered while scrolling join the scan before starting', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  let loaded = false;
  h.onScroll = top => {
    if (top > 0 && !loaded) { loaded = true; h.addChannel('Fixture Lazy'); }
  };
  await h.scan();
  assert.equal(h.controller.getState().phase, 'ready');
  assert.equal(h.controller.getState().total, 2);
  assert.deepEqual(h.actions, []);
  await h.start();
  assert.equal(h.controller.getState().completed, 2);
  assert.equal(h.actions.includes('confirm:Fixture Lazy'), true);
});

test('account changes halt the operation before confirming', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  h.onDialog = () => h.doc.getElementById('account').setAttribute('href', '/@different-fixture-account');
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /account changed/i);
  assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
});

test('YouTube navigation interrupts the run before confirming', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  h.onDialog = () => h.win.dispatchEvent(new h.win.Event('yt-navigate-start'));
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'stopped');
  assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
});

test('leaving the supported URL halts even without a YouTube navigation event', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  h.onDialog = () => h.win.history.replaceState(null, '', '/feed/subscriptions');
  await h.scan(); await h.start();
  assert.equal(h.controller.getState().phase, 'error');
  assert.match(h.controller.getState().error, /Return to YouTube/i);
  assert.equal(h.actions.some(action => action.startsWith('confirm:')), false);
});

test('unknown controls stop scanning instead of reporting no subscriptions', async t => {
  const h = harness(t, { channels: ['Fixture Alpha'] });
  const { button, renderer } = h.rows.get('Fixture Alpha');
  button.textContent = 'New unsupported design'; button.removeAttribute('aria-label'); renderer.removeAttribute('subscribed');
  await h.scan();
  assert.equal(h.controller.getState().phase, 'error');
  assert.equal(h.controller.getState().verified, false);
  assert.match(h.controller.getState().error, /unsupported subscription control/i);
  assert.deepEqual(h.actions, []);
});

test('runtime listener responds only to this extension and the expected message source', t => {
  const h = harness(t);
  const [listener] = h.listeners;
  const responses = [];
  const reply = value => responses.push(value);
  const message = { source: 'clearsubs', command: 'status' };
  assert.equal(listener(message, { id: 'another-extension' }, reply), false);
  assert.equal(listener({ ...message, source: 'page-script' }, { id: h.chrome.runtime.id }, reply), false);
  assert.equal(responses.length, 0);
  assert.equal(listener(message, { id: h.chrome.runtime.id }, reply), false);
  assert.equal(responses.length, 1);
  assert.equal(responses[0].ok, true);
  assert.equal(responses[0].state.phase, 'idle');
});
