/**
 * Isolated-world content script for the four auto-captured providers.
 *
 * Responsibilities
 *   1. Relay raw network payloads from capture-main.js to the service worker.
 *   2. Provide a DOM scrape as a fallback when the network hook misses
 *      (SSR pages, changed endpoints, full-page reloads).
 *
 * The service worker owns parsing/merging, so this file stays dependency-free.
 */

(() => {
  if (window.__AIKB_BRIDGE__) return;
  window.__AIKB_BRIDGE__ = true;

  const HOST_PLATFORM = {
    'chat.deepseek.com': 'deepseek',
    'www.kimi.com': 'kimi',
    'kimi.com': 'kimi',
    'kimi.moonshot.cn': 'kimi',
    'chat.qwen.ai': 'qwen',
    'tongyi.aliyun.com': 'qwen',
    'www.tongyi.com': 'qwen',
    'www.doubao.com': 'doubao',
    'doubao.com': 'doubao',
  };

  const platform = HOST_PLATFORM[location.hostname] || null;
  if (!platform) return;

  /* ---------------------------------------------------------- network relay */

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__aikb !== true || data.kind !== 'network') return;
    if (typeof data.text !== 'string' || data.text.length < 80) return;

    chrome.runtime
      .sendMessage({
        type: 'capture-raw',
        platform,
        url: data.url || location.href,
        href: location.href,
        text: data.text,
      })
      .catch(() => {
        // Service worker asleep / extension reloaded — ignore.
      });
  });

  /* ------------------------------------------------------------ DOM scrape */

  const ROLE_USER_HINT = /(^|[\s_-])(user|human|question|asker|self|prompt)([\s_-]|$)/i;
  const ROLE_AI_HINT = /(^|[\s_-])(assistant|bot|answer|reply|response|ai|markdown|model)([\s_-]|$)/i;

  function descriptor(element) {
    const parts = [element.className, element.id, element.getAttribute?.('aria-label'), element.getAttribute?.('data-testid'), element.getAttribute?.('data-role')];
    return parts.filter((p) => typeof p === 'string' && p).join(' ').toLowerCase();
  }

  function guessRole(element) {
    let node = element;
    for (let depth = 0; depth < 7 && node; depth += 1, node = node.parentElement) {
      const descriptorText = descriptor(node);
      if (ROLE_USER_HINT.test(descriptorText)) return 'user';
      if (ROLE_AI_HINT.test(descriptorText)) return 'assistant';
    }
    return null;
  }

  function findMessageNodes() {
    const explicit = document.querySelectorAll('[data-message-author-role]');
    if (explicit.length >= 2) return [...explicit];

    let best = null;
    let bestScore = 0;
    const containers = document.querySelectorAll('div, ul, ol, article, section, main');

    for (const container of containers) {
      const children = [...container.children];
      if (children.length < 2 || children.length > 400) continue;

      const qualified = children.filter((child) => {
        const text = (child.innerText || '').trim();
        if (text.length < 6) return false;
        // Sidebars / nav items are link-heavy and short.
        if (child.querySelectorAll('a').length > 4 && text.length < 120) return false;
        return true;
      });
      if (qualified.length < 2) continue;

      const coverage = qualified.length / children.length;
      if (coverage < 0.6) continue;

      const totalChars = qualified.reduce((sum, c) => sum + (c.innerText || '').length, 0);
      const score = qualified.length * coverage * Math.log(1 + totalChars);
      if (score > bestScore) {
        bestScore = score;
        best = qualified;
      }
    }

    return best || [];
  }

  function extractDom() {
    const nodes = findMessageNodes();
    const messages = [];
    const seen = new Set();

    for (const node of nodes) {
      const text = (node.innerText || '').trim();
      if (!text || text.length < 3) continue;

      // Skip a node that encloses an already-captured message.
      const isNested = nodes.some(
        (other) => other !== node && other.contains(node) && other.innerText !== node.innerText,
      );
      if (isNested) continue;

      if (seen.has(text)) continue;
      seen.add(text);

      const role =
        guessRole(node) ||
        (messages.length % 2 === 0 ? 'user' : 'assistant');

      messages.push({ role, content: text });
    }

    const title =
      (document.querySelector('h1')?.innerText || '').trim() ||
      (document.title || '').replace(/\s*[-|｜].*$/, '').trim() ||
      null;

    return { platform, url: location.href, title, messages, source: 'dom' };
  }

  function extractSelection() {
    const text = String(window.getSelection?.() || '').trim();
    if (!text) return null;
    return {
      platform,
      url: location.href,
      title: (document.title || '').replace(/\s*[-|｜].*$/, '').trim() || '网页摘录',
      messages: [{ role: 'assistant', content: text }],
      source: 'manual',
    };
  }

  /* --------------------------------------------------------------- messages */

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === 'ping') {
      sendResponse({ ok: true, platform });
      return false;
    }

    if (message.type === 'extract-dom') {
      try {
        const result = extractDom();
        sendResponse({ ok: true, ...result });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
      return false;
    }

    if (message.type === 'extract-selection') {
      sendResponse({ ok: true, capture: extractSelection() });
      return false;
    }

    return false;
  });
})();
