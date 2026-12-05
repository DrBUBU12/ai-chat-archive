/**
 * Isolated-world content script for auto-captured chat providers.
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
    'www.qianwen.com': 'qwen',
    'tongyi.aliyun.com': 'qwen',
    'www.tongyi.com': 'qwen',
    'www.doubao.com': 'doubao',
    'doubao.com': 'doubao',
    'chatgpt.com': 'chatgpt',
    'gemini.google.com': 'gemini',
  };

  const platform = HOST_PLATFORM[location.hostname] || null;
  if (!platform) return;

  /* ---------------------------------------------------------- network relay */

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__aikb !== true || data.kind !== 'network') return;
    if (typeof data.text !== 'string' || data.text.length < 80) return;

    try {
      chrome.runtime.sendMessage({
        type: 'capture-raw',
        platform,
        url: data.url || location.href,
        href: location.href,
        text: data.text,
      }).catch(() => {});
    } catch {
      // An old page context can throw synchronously after extension reload.
    }
  });

  /* ------------------------------------------------------------ DOM scrape */

  function extractDom() {
    const { messages, title } = globalThis.__AIKB_DOM_ADAPTERS__.read(platform);
    return { platform, url: location.href, title, messages, source: 'dom' };
  }

  // Streaming providers do not necessarily fetch a JSON history after replying.
  // Observe message text as well; stable DOM ids update a streamed reply in place.
  let captureTimer;
  let lastSnapshot = '';
  let saving = false;
  async function autoSave() {
    if (saving) return scheduleSave();
    const payload = extractDom();
    if (payload.messages.length < 2 || payload.messages.at(-1).role !== 'assistant') return;
    const snapshot = JSON.stringify([payload.url, payload.messages]);
    if (snapshot === lastSnapshot) return;
    saving = true;
    try {
      const result = await chrome.runtime.sendMessage({ type: 'capture-dom-auto', payload });
      if (result?.ok) lastSnapshot = snapshot;
    } catch {
      // Reloading the extension invalidates existing content-script contexts.
    } finally {
      saving = false;
    }
  }
  function scheduleSave() {
    clearTimeout(captureTimer);
    captureTimer = setTimeout(autoSave, 1200);
  }
  new MutationObserver(scheduleSave).observe(document.documentElement, {
    childList: true, characterData: true, subtree: true,
  });
  scheduleSave();
  // Retry if auto-capture was disabled when an otherwise unchanged chat loaded.
  document.addEventListener('visibilitychange', scheduleSave);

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
