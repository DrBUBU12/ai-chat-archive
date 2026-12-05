import { highlight } from '../shared/search.js';
import { platformById } from '../shared/constants.js';
import { formatDate } from '../shared/format.js';

const $ = (id) => document.getElementById(id);

const state = {
  query: '',
  platform: null,
  mode: 'recent',
  platforms: [],
  busy: false,
};

const send = (message) =>
  chrome.runtime.sendMessage(message).catch((error) => ({
    ok: false,
    error: String(error?.message || error),
  }));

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
  span.title = meta.label;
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
  all.textContent = '全部';
  all.setAttribute('aria-pressed', String(state.platform === null));
  all.addEventListener('click', () => {
    state.platform = null;
    renderChips();
    runSearch();
  });
  nav.append(all);

  for (const id of state.platforms) {
    const meta = platformById(id);
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.textContent = meta.label;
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
    empty.innerHTML = state.query
      ? '没有找到匹配的对话。<br />试试更短的关键词，或者换个说法。'
      : '还没有归档任何对话。<br />打开 DeepSeek / Kimi / 通义千问 / 豆包，<br />随便聊一句就会自动存进来。';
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
    appendHighlighted(title, conversation.title || '未命名对话', state.query);
    head.append(title);
    article.append(head);

    const meta = document.createElement('div');
    meta.className = 'hit-meta';
    meta.append(document.createTextNode(formatDate(conversation.updatedAt) || '未知时间'));
    meta.append(document.createTextNode('·'));
    meta.append(document.createTextNode(`${conversation.messageCount || 0} 条`));
    article.append(meta);

    if (withSnippets && hit.matches?.length) {
      for (const match of hit.matches) {
        const p = document.createElement('p');
        p.className = 'snippet';
        const tag = document.createElement('span');
        tag.className = 'role-tag';
        tag.textContent = match.role === 'user' ? '我' : 'AI';
        p.append(tag);
        appendHighlighted(p, match.snippet || '', state.query);
        article.append(p);
      }
    } else if (hit.titleHit) {
      const p = document.createElement('p');
      p.className = 'snippet faint';
      p.textContent = '标题命中';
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
    toast(result?.error || '读取失败', true);
    return;
  }
  $('meta').textContent = result.total ? `共 ${result.total} 个对话` : '';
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
  meta.textContent = '搜索中…';

  const result = await send({
    type: 'search',
    query,
    options: { limit: 50, platform: state.platform },
  });

  if (!result?.ok) {
    meta.textContent = '';
    toast(result?.error || '搜索失败', true);
    return;
  }

  meta.textContent = result.total
    ? `${result.total} 个对话命中${result.total > result.hits.length ? `，显示前 ${result.hits.length} 个` : ''}`
    : '没有命中';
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
  const original = button.textContent;
  button.disabled = true;
  button.innerHTML = '<span class="spinner"></span> 读取页面…';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('没有活动标签页');

    const extracted = await chrome.tabs
      .sendMessage(tab.id, { type: 'extract-dom' })
      .catch(() => null);

    if (!extracted?.ok) {
      throw new Error('这个页面不支持抓取，请在受支持的对话页面使用');
    }
    if (!extracted.messages?.length) {
      throw new Error('页面上没识别出对话内容，试试先滚动加载完整对话');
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

    if (!result?.ok) throw new Error(result?.error || '保存失败');

    toast(`已保存：新增 ${result.inserted} 条，共 ${result.total} 条`);
    await refreshPlatforms();
    if (state.mode === 'recent') await runRecent();
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.busy = false;
    button.disabled = false;
    button.textContent = original;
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
    toast(result?.error || '导出失败', true);
    return;
  }
  download(result.filename, result.content, result.mime);
  toast('备份已导出');
}

async function importFile(file) {
  const text = await file.text();
  const result = await send({ type: 'import', text, filename: file.name });
  if (!result?.ok) {
    toast(result?.error || '导入失败', true);
    return;
  }
  const summary =
    result.mode === 'backup'
      ? `恢复 ${result.conversations} 个对话 / ${result.messages} 条消息`
      : `导入 ${result.conversations} 个对话，新增 ${result.inserted} 条消息`;
  toast(summary);
  await refreshPlatforms();
  await runSearch();
}

/* ------------------------------------------------------------------- wire */

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'archive-updated') return;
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
  await refreshPlatforms();
  await runRecent();
  $('q').focus();
})();
