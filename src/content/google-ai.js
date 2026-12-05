/**
 * Google search pages: AI Overview / AI Mode are not conversation products
 * with backfillable history, and search volume is enormous. So we never
 * auto-capture here — we inject one button, and only what you click is stored.
 */

(() => {
  if (window.__AIKB_GOOGLE__) return;
  window.__AIKB_GOOGLE__ = true;

  function currentQuery() {
    const fromUrl = new URL(location.href).searchParams.get('q');
    if (fromUrl) return fromUrl.trim();
    const input = document.querySelector('textarea[name="q"], input[name="q"]');
    return (input?.value || '').trim();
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
    const aiText = selection || globalThis.__AIKB_DOM_ADAPTERS__.readGoogle();

    if (!aiText) {
      toast('未找到 AI 概览，请先展开 AI 回答，或选中需要保存的文字', true);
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
          ...(query ? [{ id: 'query', role: 'user', content: query }] : []),
          { id: 'answer', role: 'assistant', content: aiText },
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
