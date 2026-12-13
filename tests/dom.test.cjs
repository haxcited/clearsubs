const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const DOM = require('../extension/dom.js');

// Synthetic markup only. No real account/channel list is shipped in this repo.
function fixture(markup) {
  const dom = new JSDOM('<!doctype html><html><body>' + markup + '</body></html>', {
    url: 'https://www.youtube.com/feed/channels', pretendToBeVisual: true
  });
  // JSDOM has no layout engine. Give connected nodes a layout box; production
  // visibility/hidden-ancestor checks still run against computed styles.
  dom.window.Element.prototype.getClientRects = function () {
    return this.isConnected ? [{ x: 0, y: 0, width: 120, height: 40 }] : [];
  };
  return dom.window.document;
}

function row(handle, title, controls, extra = '') {
  return `<ytd-channel-renderer ${extra}>
    <a href="/@${handle}"></a>
    <ytd-channel-name id="channel-title"><yt-formatted-string id="text">${title}</yt-formatted-string></ytd-channel-name>
    ${controls}
  </ytd-channel-renderer>`;
}

function subscribed(title) {
  return `<button aria-label="Current setting is personalized notifications. Tap to change your notification setting for ${title}">Subscribed</button>`;
}

function dialog(name, language = 'en') {
  const prompt = language === 'tr' ? `${name} aboneliğinden çıkılsın mı?` : `Unsubscribe from ${name}?`;
  const cancel = language === 'tr' ? 'İptal' : 'Cancel';
  const confirm = language === 'tr' ? 'Abonelikten çık' : 'Unsubscribe';
  return `<tp-yt-paper-dialog role="dialog"><yt-confirm-dialog-renderer>
    <div>${prompt}</div><button>${cancel}</button><button id="confirm">${confirm}</button>
  </yt-confirm-dialog-renderer></tp-yt-paper-dialog>`;
}

test('supports only HTTPS YouTube subscriptions management URLs', () => {
  for (const url of ['https://www.youtube.com/feed/channels', 'https://youtube.com/feed/channels/?view=all']) {
    assert.equal(DOM.isSupportedPage(url), true);
  }
  for (const url of ['http://www.youtube.com/feed/channels', 'https://www.youtube.com.evil.test/feed/channels',
    'https://m.youtube.com/feed/channels', 'https://www.youtube.com/watch?v=test', 'not a URL']) {
    assert.equal(DOM.isSupportedPage(url), false);
  }
});

test('finds subscribed controls and skips hidden stale duplicate controls', () => {
  const doc = fixture(row('example', 'Example Channel', `
    <ytd-subscribe-button-renderer subscribed subscribe-button-invisible>
      <div invisible><button style="visibility:hidden" aria-label="Unsubscribe from Example Channel">Subscribed</button></div>
    </ytd-subscribe-button-renderer>
    ${subscribed('Example Channel')}`));
  const list = DOM.listChannels(doc);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Example Channel');
  assert.equal(list[0].key, 'https://www.youtube.com/@example');
  assert.equal(list[0].subscribed, true);
  assert.match(list[0].button.getAttribute('aria-label'), /^Current setting/);
});

test('reads the channel title leaf without visible verification badge or tooltip text', () => {
  const doc = fixture(row('example-brand', 'Example Brand', subscribed('Example Brand')) + dialog('Example Brand'));
  doc.querySelector('ytd-channel-name').insertAdjacentHTML('beforeend',
    '<span aria-label="Verified"> Verified</span><tp-yt-paper-tooltip> Verified creator</tp-yt-paper-tooltip>');
  assert.match(doc.querySelector('#channel-title').textContent, /Verified/);
  const [channel] = DOM.listChannels(doc);
  assert.equal(channel.name, 'Example Brand');
  assert.ok(DOM.findUnsubscribeDialog(doc, channel.name));
});

test('does not treat Subscribe as subscribed even with stale subscribed attribute', () => {
  const doc = fixture(row('example', 'Example Channel', `
    <ytd-subscribe-button-renderer subscribed><button aria-label="Subscribe to Example Channel.">Subscribe</button></ytd-subscribe-button-renderer>`));
  const list = DOM.listChannels(doc);
  assert.equal(list.length, 1);
  assert.equal(list[0].subscribed, false);
});

test('handles Turkish subscribed/unsubscribed button text without matching descriptions', () => {
  const doc = fixture(
    row('ornek', 'Örnek Kanal', '<button>Abone olundu</button><div>Abonelikten çık</div>') +
    row('diger', 'Diğer Kanal', '<button>Abone ol</button>') +
    row('join', 'Join Example', '<button>Join</button><div>Subscribed</div>')
  );
  assert.deepEqual(DOM.listChannels(doc).map(item => item.subscribed), [true, false, null]);
});

test('fails closed if independent visible controls contradict one another', () => {
  const doc = fixture(row('ambiguous', 'Ambiguous', subscribed('Ambiguous') + '<button>Subscribe</button>'));
  assert.equal(DOM.listChannels(doc).length, 1);
  assert.equal(DOM.listChannels(doc)[0].subscribed, null);
  assert.equal(DOM.listChannels(doc)[0].knownState, false);
  assert.equal(DOM.listChannels(doc)[0].button, null);
});

test('rejects channel links to another origin and deduplicates repeated channel URLs', () => {
  const doc = fixture(row('example', 'Example', subscribed('Example')) + row('example', 'Example', subscribed('Example')) +
    '<ytd-channel-renderer><a href="https://example.org/@offsite"></a><div id="channel-title">Offsite</div><button>Subscribed</button></ytd-channel-renderer>');
  assert.equal(DOM.listChannels(doc).length, 2);
  assert.equal(DOM.listChannels(doc)[1].subscribed, null);
  assert.equal(DOM.listChannels(doc)[1].url, null);
});

test('visibility checks hidden ancestors, invisible attributes, opacity, and detached elements', () => {
  const doc = fixture('<div hidden><button id="hidden">A</button></div><div invisible><button id="invisible">B</button></div>' +
    '<div style="opacity:0"><button id="transparent">C</button></div><button id="visible">D</button>');
  for (const id of ['hidden', 'invisible', 'transparent']) assert.equal(DOM.isVisible(doc.getElementById(id)), false);
  assert.equal(DOM.isVisible(doc.getElementById('visible')), true);
  assert.equal(DOM.isVisible(doc.createElement('button')), false);
});

test('selects the leaf unsubscribe menuitem and ignores hidden menus', () => {
  const doc = fixture('<ytd-menu-popup-renderer role="menu">' +
    '<ytd-menu-service-item-renderer role="menuitem"><tp-yt-paper-item role="menuitem" id="leaf">Unsubscribe</tp-yt-paper-item></ytd-menu-service-item-renderer>' +
    '<tp-yt-paper-item role="menuitem">None</tp-yt-paper-item></ytd-menu-popup-renderer>' +
    '<div hidden role="menuitem">Unsubscribe</div>');
  assert.equal(DOM.findUnsubscribeMenu(doc).id, 'leaf');
});

test('menu matcher is exact, localized, and fails closed on multiple menus', () => {
  const doc = fixture('<div role="menuitem">Unsubscribe from everything</div><div role="menuitem" id="tr">Abonelikten çık</div>');
  assert.equal(DOM.findUnsubscribeMenu(doc).id, 'tr');
  doc.body.insertAdjacentHTML('beforeend', '<div role="menuitem">Unsubscribe</div>');
  assert.equal(DOM.findUnsubscribeMenu(doc), null);
});

test('accepts the correct English confirmation including regex punctuation in names', () => {
  const doc = fixture(dialog('Example (One) + Two?'));
  const modal = DOM.findUnsubscribeDialog(doc, 'Example (One) + Two?');
  assert.ok(modal);
  assert.equal(DOM.findConfirmButton(modal).id, 'confirm');
});

test('accepts harmless whitespace before the question mark while requiring the complete channel name', () => {
  const title = 'Example Academy';
  for (const language of ['en', 'tr']) {
    for (const whitespace of [' ', '\u00a0', '\n']) {
      const name = title + whitespace;
      const doc = fixture(row('example-academy', name, subscribed(name)) + dialog(name, language));
      const prompt = doc.querySelector('[role="dialog"] div');
      prompt.textContent = prompt.textContent.replace(/\?$/u, whitespace + '?');
      const [channel] = DOM.listChannels(doc);
      assert.equal(channel.name, title, 'the scan trims the channel title');
      assert.ok(DOM.findUnsubscribeDialog(doc, channel.name), language + ' whitespace U+' + whitespace.codePointAt(0).toString(16));
      assert.equal(DOM.findUnsubscribeDialog(doc, 'Example'), null, 'a prefix is not the complete channel name');
      assert.equal(DOM.findUnsubscribeDialog(doc, title + ' Extra'), null, 'a different longer name must not match');
      assert.equal(DOM.findUnsubscribeDialog(doc, 'Different Academy'), null);
      const wrong = fixture(dialog(title + ' Extra' + whitespace, language));
      assert.equal(DOM.findUnsubscribeDialog(wrong, title), null, 'whitespace must not admit another channel with the same prefix');
    }
  }
});

test('never confirms a different channel, even if its name contains the intended name', () => {
  const doc = fixture(dialog('Example Extra'));
  assert.equal(DOM.findUnsubscribeDialog(doc, 'Example'), null);
  assert.equal(DOM.findUnsubscribeDialog(doc, 'Another Channel'), null);
  assert.equal(DOM.findUnsubscribeDialog(doc, ''), null);
});

test('accepts Turkish confirmation and rejects hidden/disabled confirmation controls', () => {
  const doc = fixture(dialog('Örnek Kanal', 'tr'));
  assert.ok(DOM.findUnsubscribeDialog(doc, 'Örnek Kanal'));
  doc.getElementById('confirm').disabled = true;
  assert.equal(DOM.findUnsubscribeDialog(doc, 'Örnek Kanal'), null);
  doc.getElementById('confirm').disabled = false;
  doc.querySelector('[role="dialog"]').hidden = true;
  assert.equal(DOM.findUnsubscribeDialog(doc, 'Örnek Kanal'), null);
});

test('identifies only an explicit empty state, not no matches or sign-in text', () => {
  assert.equal(DOM.isEmptyState(fixture('<ytd-message-renderer>You haven\'t subscribed to any channels yet.</ytd-message-renderer>')), true);
  assert.equal(DOM.isEmptyState(fixture('<ytd-message-renderer>Henüz hiçbir kanala abone olmadınız.</ytd-message-renderer>')), true);
  assert.equal(DOM.isEmptyState(fixture('<ytd-message-renderer>Sign in to see your subscriptions</ytd-message-renderer>')), false);
  assert.equal(DOM.isEmptyState(fixture('<nav>Subscriptions</nav>')), false);
  assert.equal(DOM.isEmptyState(fixture(row('empty-title', 'No subscriptions', '<button>Subscribed</button>'))), false);
  assert.equal(DOM.isEmptyState(fixture(row('unknown', 'Unknown controls', '<button>New UI</button>') + '<ytd-message-renderer>No subscriptions</ytd-message-renderer>')), false);
});

test('error detection scopes to alerts/toasts and ignores success notifications', () => {
  const doc = fixture('<ytd-channel-renderer>Something went wrong is our channel slogan</ytd-channel-renderer>' +
    '<tp-yt-paper-toast>Subscription removed</tp-yt-paper-toast>');
  assert.equal(DOM.hasError(doc), null);
  doc.body.insertAdjacentHTML('beforeend', '<div role="alert">Something went wrong. Try again.</div>');
  assert.equal(DOM.hasError(doc), 'Something went wrong. Try again.');
  assert.equal(DOM.hasError(fixture('<tp-yt-paper-toast>Bir sorun oluştu. Tekrar deneyin.</tp-yt-paper-toast>')), 'Bir sorun oluştu. Tekrar deneyin.');
});

test('loading requires an active visible spinner or aria-busy signal', () => {
  assert.equal(DOM.isLoading(fixture('<ytd-continuation-item-renderer><tp-yt-paper-spinner></tp-yt-paper-spinner></ytd-continuation-item-renderer>')), false);
  assert.equal(DOM.isLoading(fixture('<tp-yt-paper-spinner active></tp-yt-paper-spinner>')), true);
  assert.equal(DOM.isLoading(fixture('<div hidden><tp-yt-paper-spinner active></tp-yt-paper-spinner></div>')), false);
});

test('account marker comes only from the visible Your channel navigation link', () => {
  const doc = fixture('<nav><a href="/@public-example">Other channel</a><a href="/@my-example">Your channel</a></nav>');
  assert.equal(DOM.accountKey(doc), 'https://www.youtube.com/@my-example');
  assert.equal(DOM.accountKey(fixture('<nav><a href="/@kullanici">Kanalınız</a></nav>')), 'https://www.youtube.com/@kullanici');
  assert.equal(DOM.accountKey(fixture('<a href="/@outside-nav">Your channel</a>')), null);
});
