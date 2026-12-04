/**
 * Google search pages: AI Overview / AI Mode are not conversation products
 * with backfillable history, and search volume is enormous. So we never
 * auto-capture here — we inject one button, and only what you click is stored.
 */

(() => {
  if (window.__AIKB_GOOGLE__) return;
  window.__AIKB_GOOGLE__ = true;

  const AI_MARKERS = /(AI Overview|AI 概览|AI 模式|AI Mode)/i;
  const MIN_BLOCK_CHARS = 180;
  const MAX_BLOCK_CHARS = 40_000;

  function currentQuery() {
    const fromUrl = new URL(location.href).searchParams.get('q');
    if (fromUrl) return fromUrl.trim();
    const input = document.querySelector('textarea[name="q"], input[name="q"]');
    return (input?.value || '').trim();
  }

  function findAiBlock() {
    const all = document.querySelectorAll('div, section, article');
    let best = null;
    let bestLength = Infinity;

    for (const element of all) {
      // Only look at elements that *own* the marker, not every ancestor.
      const ownText = [...element.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join(' ');
      const hasMarker =
        AI_MARKERS.test(ownText) ||
        AI_MARKERS.test(element.getAttribute('aria-label') || '') ||
        (element.matches?.('[data-attrid*="AIOverview" i], [data-attrid*="ai_overview" i]') ?? false);
      if (!hasMarker) continue;

      // Climb until the block holds a real answer but is still local.
      let node = element;
      for (let i = 0; i < 6 && node; i += 1, node = node.parentElement) {
        const text = (node.innerText || '').trim();
        if (text.length >= MIN_BLOCK_CHARS && text.length <= MAX_BLOCK_CHARS) {
          if (text.length < bestLength) {
            bestLength = text.length;
            best = text;
          }
          break;
        }
        if (text.length > MAX_BLOCK_CHARS) break;
      }
    }

    return best;
  }

  function fallbackBlock() {
    const candidates = [
      document.querySelector('#center_col'),
      document.querySelector('main'),
      document.querySelector('#search'),
    ].filter(Boolean);

    for (const element of candidates) {
      const text = (element.innerText || '').trim();
      if (text.length >= MIN_BLOCK_CHARS) return text.slice(0, MAX_BLOCK_CHARS);
    }
    return '';
  }

  function toast(message, isError = false) {
    const node = document.createElement('div');
    node.textContent = message;
    node.style.cssText = [
      'position:fixed',
      'right:20px',
      'bottom:84px',
      'z-index:2147483647',
      'padding:10px 14px',
      'border-radius:10px',
      'font:13px/1.4 -apple-system,system-ui,"Segoe UI",sans-serif',
      `background:${isError ? '#b3261e' : '#1f2937'}`,
      'color:#fff',
      'box-shadow:0 8px 24px rgba(0,0,0,.25)',
      'opacity:0',
      'transition:opacity .18s ease',
    ].join(';');
    document.body.appendChild(node);
    requestAnimationFrame(() => {
      node.style.opacity = '1';
    });
    setTimeout(() => {
      node.style.opacity = '0';
      setTimeout(() => node.remove(), 220);
    }, 2200);
  }

  async function save() {
    const selection = String(window.getSelection?.() || '').trim();
    const query = currentQuery();
    const aiText = selection || findAiBlock() || fallbackBlock();

    if (!aiText) {
      toast('没有找到可保存的内容', true);
      return;
    }

    const result = await chrome.runtime.sendMessage({
      type: 'capture',
      payload: {
        platform: 'google-ai',
        source: 'manual',
        title: query || 'Google AI',
        url: location.href,
        messages: [
          ...(query ? [{ role: 'user', content: query }] : []),
          { role: 'assistant', content: aiText },
        ],
      },
    });

    if (result?.ok) {
      toast(selection ? '已保存选中的内容' : '已保存这次 AI 回答');
    } else {
      toast('保存失败：' + (result?.error || '未知错误'), true);
    }
  }

  function mount() {
    if (document.getElementById('aikb-save-button')) return;
    const button = document.createElement('button');
    button.id = 'aikb-save-button';
    button.type = 'button';
    button.title = '把当前 AI 回答存进本地档案';
    button.textContent = '存入档案';
    button.style.cssText = [
      'position:fixed',
      'right:20px',
      'bottom:20px',
      'z-index:2147483647',
      'padding:10px 16px',
      'border:none',
      'border-radius:999px',
      'cursor:pointer',
      'font:600 13px/1 -apple-system,system-ui,"Segoe UI",sans-serif',
      'background:#1a73e8',
      'color:#fff',
      'box-shadow:0 6px 18px rgba(26,115,232,.35)',
    ].join(';');
    button.addEventListener('click', () => {
      save().catch((error) => toast('保存失败：' + error.message, true));
    });
    document.body.appendChild(button);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }

  // Google re-renders results without a navigation in AI Mode.
  const observer = new MutationObserver(() => {
    if (!document.getElementById('aikb-save-button')) mount();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
