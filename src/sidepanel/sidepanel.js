import { highlight } from '../shared/search.js';
import { platformById } from '../shared/constants.js';
import { formatDate } from '../shared/format.js';
import {
  t,
  tCount,
  setLanguage,
  normalizeLanguage,
  localizeDocument,
  htmlLang,
  platformLabel,
  titleOrFallback,
} from '../shared/i18n.js';

const $ = (id) => document.getElementById(id);

const state = {
  query: '',
  platform: null,
  mode: 'recent',
  platforms: [],
  busy: false,
  language: 'zh',
};

const send = (message) =>
  chrome.runtime.sendMessage(message).catch((error) => ({
    ok: false,
    error: String(error?.message || error),
  }));

/* ---------------------------------------------------------------- language */

function applyLanguage(language) {
  state.language = setLanguage(language);
  document.documentElement.lang = htmlLang(state.language);
  localizeDocument();
  updateLanguageButton();
}

function updateLanguageButton() {
  const button = $('langToggle');
  button.textContent = state.language === 'zh' ? 'EN' : '中';
  button.title = t('language.toggleTitle');
  button.setAttribute('aria-label', t('language.toggleTitle'));
}

async function changeLanguage(language) {
  const result = await send({ type: 'settings:set', patch: { language } });
  if (!result?.ok) {
    toast(result?.error || t('common.loadFailed'), true);
    return;
  }
  applyLanguage(result.settings?.language || language);
  await refreshPlatforms();
  await runSearch();
}

/* ------------------------------------------------------------------ toast */

let toastTimer;
function toast(text, isError = false) {
  const node = $('toast');
  node.textContent = text;
  node.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.className = 'toast';
  }, 2200);
}

/* ----------------------------------------------------------------- render */

function makeBadge(platform) {
  const meta = platformById(platform);
  const span = document.createElement('span');
  span.className = 'badge';
  span.style.color = meta.color;
  const dot = document.createElement('i');
  dot.className = 'dot';
  dot.style.background = meta.color;
  span.append(dot, document.createTextNode(meta.short));
  span.title = platformLabel(platform);
  return span;
}

function appendHighlighted(container, text, query) {
  for (const chunk of highlight(text, query)) {
    if (chunk.hit) {
      const mark = document.createElement('mark');
      mark.textContent = chunk.text;
      container.append(mark);
    } else {
      container.append(document.createTextNode(chunk.text));
    }
  }
}

function renderChips() {
  const nav = $('filters');
  nav.textContent = '';

  const all = document.createElement('button');
  all.className = 'chip';
  all.textContent = t('common.all');
  all.setAttribute('aria-pressed', String(state.platform === null));
  all.addEventListener('click', () => {
    state.platform = null;
    renderChips();
    runSearch();
  });
  nav.append(all);

  for (const id of state.platforms) {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.textContent = platformLabel(id);
    chip.setAttribute('aria-pressed', String(state.platform === id));
    chip.addEventListener('click', () => {
      state.platform = state.platform === id ? null : id;
      renderChips();
      runSearch();
    });
    nav.append(chip);
  }
}

function renderHits(hits, { withSnippets }) {
  const root = $('results');
  root.textContent = '';

  if (!hits.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = state.query ? t('side.empty.search') : t('side.empty.none');
    root.append(empty);
    return;
  }

  for (const hit of hits) {
    const { conversation } = hit;
    const article = document.createElement('article');
    article.className = 'hit';
    article.tabIndex = 0;

    const head = document.createElement('div');
    head.className = 'hit-head';
    head.append(makeBadge(conversation.platform));

    const title = document.createElement('div');
    title.className = 'hit-title';
    appendHighlighted(title, titleOrFallback(conversation.title), state.query);
    head.append(title);
    article.append(head);

    const meta = document.createElement('div');
    meta.className = 'hit-meta';
    meta.append(document.createTextNode(formatDate(conversation.updatedAt) || t('common.unknownTime')));
    meta.append(document.createTextNode('·'));
    meta.append(document.createTextNode(tCount('common.messagesShort', conversation.messageCount || 0)));
    article.append(meta);

    if (withSnippets && hit.matches?.length) {
      for (const match of hit.matches) {
        const p = document.createElement('p');
        p.className = 'snippet';
        const tag = document.createElement('span');
        tag.className = 'role-tag';
        tag.textContent = match.role === 'user' ? t('common.me') : t('common.ai');
        p.append(tag);
        appendHighlighted(p, match.snippet || '', state.query);
        article.append(p);
      }
    } else if (hit.titleHit) {
      const p = document.createElement('p');
      p.className = 'snippet faint';
      p.textContent = t('side.titleMatch');
      article.append(p);
    }

    const open = () => {
      if (conversation.url) {
        chrome.tabs.create({ url: conversation.url });
      } else {
        openInDashboard(conversation.id);
      }
    };
    article.addEventListener('click', open);
    article.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });

    root.append(article);
  }
}

function openInDashboard(id) {
  const url = chrome.runtime.getURL(
    `src/dashboard/dashboard.html?id=${encodeURIComponent(id)}`,
  );
  chrome.tabs.create({ url });
}

/* ------------------------------------------------------------------- data */

async function refreshPlatforms() {
  const stats = await send({ type: 'stats' });
  if (!stats?.ok) return;
  state.platforms = Object.keys(stats.byPlatform || {}).sort();
  renderChips();
}

async function runRecent() {
  state.mode = 'recent';
  const result = await send({
    type: 'listConversations',
    options: { limit: 30, platform: state.platform },
  });
  if (!result?.ok) {
    toast(result?.error || t('common.loadFailed'), true);
    return;
  }
  $('meta').textContent = result.total ? tCount('common.conversations', result.total) : '';
  renderHits(
    result.conversations.map((conversation) => ({
      conversation,
      matches: [],
      titleHit: false,
    })),
    { withSnippets: false },
  );
}

async function runSearch() {
  const query = state.query.trim();
  if (!query) {
    await runRecent();
    return;
  }

  state.mode = 'search';
  const meta = $('meta');
  meta.textContent = t('common.searching');

  const result = await send({
    type: 'search',
    query,
    options: { limit: 50, platform: state.platform },
  });

  if (!result?.ok) {
    meta.textContent = '';
    toast(result?.error || t('common.searchFailed'), true);
    return;
  }

  meta.textContent = result.total
    ? result.total > result.hits.length
      ? tCount('search.hitsShown', result.total, { shown: result.hits.length })
      : tCount('search.hits', result.total)
    : t('common.noHits');
  renderHits(result.hits, { withSnippets: true });
}

let debounceTimer;
function scheduleSearch() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(runSearch, 170);
}

/* ---------------------------------------------------------------- actions */

async function saveCurrentPage() {
  if (state.busy) return;
  state.busy = true;
  const button = $('saveCurrent');
  button.disabled = true;
  button.innerHTML = `<span class="spinner"></span> ${t('side.saveCurrent.reading')}`;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error(t('side.noActiveTab'));

    const extracted = await chrome.tabs
      .sendMessage(tab.id, { type: 'extract-dom' })
      .catch(() => null);

    if (!extracted?.ok) {
      throw new Error(t('side.pageUnsupported'));
    }
    if (!extracted.messages?.length) {
      throw new Error(t('side.noMessages'));
    }

    const result = await send({
      type: 'capture',
      payload: {
        platform: extracted.platform,
        url: extracted.url,
        title: extracted.title,
        messages: extracted.messages,
        source: 'dom',
      },
    });

    if (!result?.ok) throw new Error(result?.error || t('common.saveFailed'));

    toast(t('side.saved', { inserted: result.inserted, total: result.total }));
    await refreshPlatforms();
    if (state.mode === 'recent') await runRecent();
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.busy = false;
    button.disabled = false;
    button.textContent = t('side.saveCurrent');
  }
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportAll() {
  const result = await send({ type: 'export', kind: 'backup' });
  if (!result?.ok) {
    toast(result?.error || t('common.exportFailed'), true);
    return;
  }
  download(result.filename, result.content, result.mime);
  toast(t('common.backupExported'));
}

async function importFile(file) {
  const text = await file.text();
  const result = await send({ type: 'import', text, filename: file.name });
  if (!result?.ok) {
    toast(result?.error || t('common.importFailed'), true);
    return;
  }
  const summary =
    result.mode === 'backup'
      ? t('import.restored', { conversations: result.conversations, messages: result.messages })
      : t('import.imported', { conversations: result.conversations, inserted: result.inserted });
  toast(summary);
  await refreshPlatforms();
  await runSearch();
}

/* ------------------------------------------------------------------- wire */

chrome.runtime.onMessage.addListener((message) => {
  if (!message) return;
  if (message.type === 'language-changed') {
    const next = normalizeLanguage(message.language);
    if (next !== state.language) {
      applyLanguage(next);
      refreshPlatforms().then(runSearch).catch((error) => toast(error.message, true));
    }
    return;
  }
  if (message.type !== 'archive-updated') return;
  refreshPlatforms().then(runSearch).catch((error) => toast(error.message, true));
});

$('q').addEventListener('input', (event) => {
  state.query = event.target.value;
  scheduleSearch();
});

$('q').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.target.value = '';
    state.query = '';
    runRecent();
  }
});

$('langToggle').addEventListener('click', () => {
  changeLanguage(state.language === 'zh' ? 'en' : 'zh').catch((error) => toast(error.message, true));
});

$('saveCurrent').addEventListener('click', saveCurrentPage);
$('exportBtn').addEventListener('click', exportAll);

$('importBtn').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) await importFile(file);
});

$('openDashboard').addEventListener('click', () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL('src/dashboard/dashboard.html'),
  });
});

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    $('q').focus();
    $('q').select();
  }
});

(async function init() {
  const settings = await send({ type: 'settings:get' });
  applyLanguage(settings?.ok ? settings.settings.language : 'zh');
  await refreshPlatforms();
  await runRecent();
  $('q').focus();
})();
