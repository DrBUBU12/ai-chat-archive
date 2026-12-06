/**
 * Google AI Overview / AI Mode: explicit manual capture only. AI Mode saves
 * every rendered turn in the current thread, without scraping the thread list.
 *
 * Content scripts cannot import ES modules, so the few button / toast strings
 * are duplicated here instead of using shared/i18n.js.
 */

(() => {
  if (window.__AIKB_GOOGLE__) return;
  window.__AIKB_GOOGLE__ = true;

  const STRINGS = {
    zh: {
      saveButton: '存入档案',
      saveButtonTitle: '把当前 AI 回答存进本地档案',
      noOverview: '未找到 AI 概览或 AI Mode 对话，请先展开 AI 回答，或选中需要保存的文字',
      savedSelection: '已保存选中的内容',
      savedAnswer: '已保存这次 AI 回答',
      saveFailed: '保存失败：{error}',
      unknownError: '未知错误',
    },
    en: {
      saveButton: 'Save to archive',
      saveButtonTitle: 'Save this AI answer to the local archive',
      noOverview: 'No AI Overview or AI Mode conversation found. Expand the AI answer or select the text to save.',
      savedSelection: 'Selection saved',
      savedAnswer: 'AI answer saved',
      saveFailed: 'Save failed: {error}',
      unknownError: 'Unknown error',
    },
  };

  let language = 'zh';
  let saveButton = null;
  let buttonObserver = null;

  function tt(key, vars) {
    const dict = STRINGS[language] || STRINGS.zh;
    const template = dict[key] ?? STRINGS.zh[key] ?? key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  }

  async function loadLanguage() {
    try {
      const result = await chrome.runtime.sendMessage({ type: 'settings:get' });
      if (result?.ok) {
        language = result.settings?.language === 'en' ? 'en' : 'zh';
      }
    } catch {
      // Service worker asleep or extension reloading; keep the default.
    }
  }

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

  function extractDom() {
    const adapters = globalThis.__AIKB_DOM_ADAPTERS__;
    const chat = adapters.readGoogleMode();
    // Ordinary results can include an empty AI Mode root below the Overview.
    // Only actual turns (or the explicit AI Mode URL) identify an AI Mode page.
    const mode = new URL(location.href).searchParams.get('udm') === '50'
      || chat.messages.length > 0;
    const query = currentQuery();
    const selection = String(window.getSelection?.() || '').trim();
    const answer = mode ? '' : adapters.readGoogle();
    return {
      platform: mode ? 'google-ai-mode' : 'google-ai',
      source: 'manual',
      title: (mode && chat.title) || query || 'Google AI',
      url: location.href,
      messages: selection ? [{ role: 'assistant', content: selection }] : mode ? chat.messages : answer ? [
        ...(query ? [{ id: 'query', role: 'user', content: query }] : []),
        { id: 'answer', role: 'assistant', content: answer },
      ] : [],
    };
  }

  async function save() {
    const selection = String(window.getSelection?.() || '').trim();
    const payload = extractDom();
    if (!payload.messages.length || (!selection && payload.messages.at(-1).role !== 'assistant')) {
      toast(tt('noOverview'), true);
      return;
    }

    const result = await chrome.runtime.sendMessage({
      type: 'capture',
      payload,
    });

    if (result?.ok) {
      toast(selection ? tt('savedSelection') : tt('savedAnswer'));
    } else {
      toast(tt('saveFailed', { error: result?.error || tt('unknownError') }), true);
    }
  }

  function updateButton() {
    if (!saveButton) return;
    saveButton.title = tt('saveButtonTitle');
    saveButton.textContent = tt('saveButton');
  }

  function mount() {
    if (document.getElementById('aikb-save-button')) return;
    saveButton = document.createElement('button');
    saveButton.id = 'aikb-save-button';
    saveButton.type = 'button';
    saveButton.style.cssText = [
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
    updateButton();
    saveButton.addEventListener('click', () => {
      save().catch((error) => toast(tt('saveFailed', { error: error.message }), true));
    });
    document.body.appendChild(saveButton);
    // Overview follow-ups enter AI Mode without reloading. Google hides other
    // body children with inline display:none, including our existing button.
    buttonObserver?.disconnect();
    buttonObserver = new MutationObserver(() => {
      if (saveButton?.style.display === 'none') {
        saveButton.style.removeProperty('display');
      }
    });
    buttonObserver.observe(saveButton, { attributes: true, attributeFilter: ['style'] });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'extract-dom') {
      sendResponse({ ok: true, ...extractDom() });
      return false;
    }
    if (message?.type === 'ping') {
      sendResponse({ ok: true, platform: extractDom().platform });
      return false;
    }
    if (message?.type !== 'language-changed') return;
    language = message.language === 'en' ? 'en' : 'zh';
    updateButton();
  });

  async function init() {
    await loadLanguage();
    mount();
    // Google re-renders results without a navigation in AI Mode.
    const observer = new MutationObserver(() => {
      if (!document.getElementById('aikb-save-button')) {
        saveButton = null;
        mount();
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
