/**
 * Runs in the page's MAIN world (manifest: "world": "MAIN").
 *
 * It only *observes* traffic the page already makes: fetch() and
 * XMLHttpRequest are wrapped, responses are cloned, and anything that looks
 * like a chat payload is forwarded to the isolated content script via
 * window.postMessage.
 *
 * No credentials are read, no extra requests are made.
 */

(() => {
  const FLAG = '__AIKB_NETWORK_HOOK__';
  if (window[FLAG]) return;
  window[FLAG] = true;

  const LOOKS_LIKE_CHAT =
    /"(role|sender|chat_messages|messages|content)"\s*:/i;

  function forward(url, text) {
    if (!text || text.length < 80) return;
    if (!LOOKS_LIKE_CHAT.test(text)) return;
    try {
      window.postMessage(
        { __aikb: true, kind: 'network', url: String(url || ''), text },
        window.location.origin,
      );
    } catch {
      // Structured-clone failure (rare, huge payloads) — drop silently.
    }
  }

  function isLikelyJson(contentType, text) {
    if (/json/i.test(contentType || '')) return true;
    const head = text.trimStart().slice(0, 1);
    return head === '{' || head === '[';
  }

  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function patchedFetch(...args) {
      const promise = originalFetch.apply(this, args);
      promise
        .then((response) => {
          try {
            const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;
            const contentType = response.headers.get('content-type') || '';
            if (!/json|text\/plain/i.test(contentType)) return;
            response
              .clone()
              .text()
              .then((text) => {
                if (isLikelyJson(contentType, text)) forward(url, text);
              })
              .catch(() => {});
          } catch {
            /* ignore */
          }
        })
        .catch(() => {});
      return promise;
    };
  }

  const XHR = window.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    const originalOpen = XHR.prototype.open;
    const originalSend = XHR.prototype.send;

    XHR.prototype.open = function patchedOpen(method, url, ...rest) {
      this.__aikbUrl = url;
      return originalOpen.call(this, method, url, ...rest);
    };

    XHR.prototype.send = function patchedSend(...args) {
      this.addEventListener('load', () => {
        try {
          let text = '';
          if (this.responseType === 'json') {
            text = JSON.stringify(this.response);
          } else if (!this.responseType || this.responseType === 'text') {
            text = this.responseText;
          }
          const contentType = this.getResponseHeader('content-type') || '';
          if (text && isLikelyJson(contentType, text)) {
            forward(this.__aikbUrl, text);
          }
        } catch {
          /* ignore */
        }
      });
      return originalSend.apply(this, args);
    };
  }
})();
