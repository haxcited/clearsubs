/* ClearSubs DOM adapter. No page internals, network requests, or account tokens. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else window.ClearSubsDOM = factory();
})(function () {
  'use strict';

  const ACTIONS = new Set(['unsubscribe', 'abonelikten çik', 'abonelikten çikin']);
  const SUBSCRIBED = new Set(['subscribed', 'abone olundu']);
  const UNSUBSCRIBED = new Set(['subscribe', 'abone ol']);

  function text(value) {
    return String(value || '').normalize('NFKC').replace(/\s+/gu, ' ').trim();
  }

  function fold(value) {
    return text(value).toLowerCase().replace(/\u0307/gu, '').replace(/ı/gu, 'i');
  }

  function documentFor(root) {
    return root || (typeof document !== 'undefined' ? document : null);
  }

  function all(root, selector) {
    const scope = documentFor(root);
    return scope && scope.querySelectorAll ? Array.from(scope.querySelectorAll(selector)) : [];
  }

  function isSupportedPage(href) {
    try {
      const url = new URL(href);
      return url.protocol === 'https:' &&
        (url.hostname === 'www.youtube.com' || url.hostname === 'youtube.com') &&
        /^\/feed\/channels\/?$/u.test(url.pathname);
    } catch (_) {
      return false;
    }
  }

  // Layout boxes alone are insufficient: YouTube keeps old subscription buttons
  // in the DOM with CSS visibility:hidden and an [invisible] ancestor.
  function isVisible(element) {
    if (!element || element.nodeType !== 1 || !element.isConnected) return false;
    const view = element.ownerDocument && element.ownerDocument.defaultView;
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      if (node.hidden || node.getAttribute('aria-hidden') === 'true' ||
          (node.hasAttribute('invisible') && node.getAttribute('invisible') !== 'false')) return false;
      if (view && view.getComputedStyle) {
        const style = view.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' ||
            style.visibility === 'collapse' || style.opacity === '0') return false;
      }
    }
    return element.getClientRects().length > 0;
  }

  function label(element) {
    return text(element && (element.getAttribute('aria-label') || element.innerText || element.textContent));
  }

  function enabled(element) {
    return !element.disabled && element.getAttribute('aria-disabled') !== 'true';
  }

  function channelURL(href) {
    try {
      const url = new URL(href, 'https://www.youtube.com');
      if (url.protocol !== 'https:' || !['youtube.com', 'www.youtube.com'].includes(url.hostname)) return null;
      const match = url.pathname.match(/^\/(@[^/]+|(?:channel|user|c)\/[^/]+)(?:\/(?:featured|videos|streams|shorts))?\/?$/u);
      return match ? 'https://www.youtube.com/' + match[1] : null;
    } catch (_) {
      return null;
    }
  }

  function subscriptionState(button) {
    const visibleText = fold(button.innerText || button.textContent);
    const accessibleText = fold(button.getAttribute('aria-label'));
    // Explicit Subscribe always wins over a stale [subscribed] attribute.
    if (UNSUBSCRIBED.has(visibleText) || /^subscribe to\s/u.test(accessibleText)) return false;
    if (SUBSCRIBED.has(visibleText) ||
        /^current setting is .+notification/u.test(accessibleText) ||
        /^unsubscribe from\s/u.test(accessibleText)) return true;
    const renderer = button.closest('ytd-subscribe-button-renderer');
    if (renderer && renderer.hasAttribute('subscribed') && renderer.getAttribute('subscribed') !== 'false') return true;
    return null;
  }

  function listChannels(root) {
    const result = [];
    const seen = new Set();
    for (const [index, row] of all(root, 'ytd-channel-renderer').entries()) {
      if (!isVisible(row)) continue;
      const candidates = all(row, 'button, [role="button"]')
        .filter(isVisible)
        .map(button => ({ button, subscribed: subscriptionState(button) }))
        .filter(item => item.subscribed !== null);
      const leaves = candidates.filter(item => !candidates.some(other => other !== item && item.button.contains(other.button)));
      // Preserve unknown rows so callers cannot mistake an unsupported layout
      // for an empty subscription list. Only a single recognized button is safe.
      const button = leaves.length === 1 ? leaves[0].button : null;
      let subscribed = leaves.length === 1 ? leaves[0].subscribed : null;
      const anchors = all(row, 'a[href]');
      let url = null;
      for (const anchor of anchors) {
        url = channelURL(anchor.getAttribute('href'));
        if (url) break;
      }
      if (url && seen.has(url)) continue;
      // querySelector on a comma list uses document order, not selector
      // priority. Prefer the name leaf so badge text cannot enter the name.
      const title = row.querySelector('ytd-channel-name #text') ||
        row.querySelector('#channel-title #text') ||
        row.querySelector('#text-container #text') ||
        row.querySelector('#channel-title');
      let name = text(title && (title.innerText || title.textContent));
      if (!name) {
        const aria = button ? button.getAttribute('aria-label') || '' : '';
        const current = aria.match(/notification setting for (.+)$/u);
        const subscribe = aria.match(/^Subscribe to (.+)\.$/u);
        const unsubscribe = aria.match(/^Unsubscribe from (.+)\.?$/u);
        name = text(current ? current[1] : subscribe ? subscribe[1] : unsubscribe ? unsubscribe[1] : '');
      }
      if (!name || !url) subscribed = null;
      if (url) seen.add(url);
      result.push({ key: url || 'unknown-row:' + index, url, name: name || null,
        subscribed, knownState: subscribed !== null, button, row });
    }
    return result;
  }

  function uniqueLeaf(elements) {
    const unique = [...new Set(elements)];
    const leaves = unique.filter(element => !unique.some(other => other !== element && element.contains(other)));
    return leaves.length === 1 ? leaves[0] : null;
  }

  function findUnsubscribeMenu(root) {
    const items = all(root, '[role="menuitem"], ytd-menu-service-item-renderer, [role="menu"] button');
    return uniqueLeaf(items.filter(element => isVisible(element) && enabled(element) && ACTIONS.has(fold(label(element)))));
  }

  function findConfirmButton(dialog) {
    if (!dialog || !isVisible(dialog)) return null;
    return uniqueLeaf(all(dialog, 'button, [role="button"]')
      .filter(element => isVisible(element) && enabled(element) && ACTIONS.has(fold(label(element)))));
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  }

  function matchingPrompt(dialogText, channelName) {
    const name = escapeRegex(fold(channelName));
    if (!name) return false;
    const value = fold(dialogText);
    // Require the full channel name in a known confirmation template. Merely
    // finding the name somewhere in a dialog could confirm a different channel.
    // YouTube preserves a channel name's trailing whitespace before its "?";
    // the scanned name is trimmed, so allow only whitespace at that boundary.
    const patterns = [
      '^unsubscribe from ' + name + '\\s*\\?\\s*(?:cancel\\s*)?(?:unsubscribe)?$',
      '^' + name + '(?: kanalinin| kanalina olan| adli kanalin)? aboneliğinden çikilsin mi\\s*\\?\\s*(?:iptal\\s*|vazgeç\\s*)?(?:abonelikten çik(?:in)?)?$',
      '^' + name + ' kanalina olan aboneliğinizden çikilsin mi\\s*\\?\\s*(?:iptal\\s*|vazgeç\\s*)?(?:abonelikten çik(?:in)?)?$'
    ];
    return patterns.some(pattern => new RegExp(pattern, 'u').test(value));
  }

  function findUnsubscribeDialog(root, channelName) {
    const candidates = all(root, '[role="dialog"], tp-yt-paper-dialog, dialog')
      .filter(element => isVisible(element) && findConfirmButton(element) &&
        matchingPrompt(element.innerText || element.textContent, channelName));
    return uniqueLeaf(candidates);
  }

  function isEmptyState(root) {
    // A channel title/description may itself say "No subscriptions". Any
    // remaining channel rows, including unknown layouts, preclude empty state.
    if (all(root, 'ytd-channel-renderer').some(isVisible)) return false;
    const patterns = [
      /^you (?:haven't|have not) subscribed to any channels(?: yet)?[.!]?$/u,
      /^you (?:don't|do not) have any subscriptions(?: yet)?[.!]?$/u,
      /^no subscriptions[.!]?$/u,
      /^henüz hiçbir kanala abone (?:olmadiniz|değilsiniz)[.!]?$/u,
      /^abonelik(?:leriniz)? yok[.!]?$/u
    ];
    return all(root, 'ytd-message-renderer, ytd-message-renderer yt-formatted-string, ytd-background-promo-renderer, ytd-background-promo-renderer yt-formatted-string, [role="status"]')
      .some(element => isVisible(element) && patterns.some(pattern => pattern.test(fold(element.innerText || element.textContent))));
  }

  function hasError(root) {
    const errorWords = /(?:\berror\b|something went wrong|try again|too many requests|unable to|could not|couldn't|is not available|\bhata\b|bir sorun oluştu|tekrar deneyin|yeniden deneyin|çok fazla istek|işlem gerçekleştirilemedi|başarisiz)/u;
    for (const element of all(root, '[role="alert"], tp-yt-paper-toast, ytd-notification-action-renderer, ytd-error-page-renderer')) {
      if (!isVisible(element)) continue;
      const message = text(element.innerText || element.textContent);
      if (message && (element.localName === 'ytd-error-page-renderer' || errorWords.test(fold(message)))) return message;
    }
    return null;
  }

  function isLoading(root) {
    return all(root, '[aria-busy="true"], tp-yt-paper-spinner[active], tp-yt-paper-spinner-lite[active], ytd-continuation-item-renderer yt-spinner')
      .some(isVisible);
  }

  function accountKey(root) {
    for (const anchor of all(root, 'ytd-guide-entry-renderer a[href], nav a[href], [role="navigation"] a[href]')) {
      if (!isVisible(anchor)) continue;
      const names = [label(anchor), anchor.getAttribute('title'), anchor.textContent].map(fold);
      if (!names.some(value => value === 'your channel' || value === 'kanaliniz')) continue;
      const url = channelURL(anchor.getAttribute('href'));
      if (url) return url;
    }
    return null;
  }

  return Object.freeze({
    isSupportedPage, isVisible, listChannels, findUnsubscribeMenu,
    findUnsubscribeDialog, findConfirmButton, isEmptyState, hasError,
    isLoading, accountKey
  });
});
