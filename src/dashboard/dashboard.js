import { highlight } from '../shared/search.js';
import { platformById } from '../shared/constants.js';
import { formatDate } from '../shared/format.js';

const $ = (id) => document.getElementById(id);

const state = {
  query: '',
  platform: null,
  platforms: [],
  hits: [],
  selectedId: null,
  conversation: null,
  messages: [],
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
  }, 2400);
}

/* --------------------------------------------------------------- helpers */

function badge(platform) {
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

/* ----------------------------------------------------------------- chips */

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
    refreshList();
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
      refreshList();
    });
    nav.append(chip);
  }
}

/* ------------------------------------------------------------------ list */

function renderList(entries, { searching }) {
  const list = $('list');
  list.textContent = '';

  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = searching
      ? '没有命中。<br />试试更短的关键词。'
      : '还没有归档任何对话。';
    list.append(empty);
    return;
  }

  for (const entry of entries) {
    const conversation = entry.conversation;
    const node = document.createElement('div');
    node.className = 'conv';
    node.tabIndex = 0;
    node.setAttribute('aria-selected', String(conversation.id === state.selectedId));

    const head = document.createElement('div');
    head.className = 'conv-head';
    head.append(badge(conversation.platform));
    const title = document.createElement('div');
    title.className = 'conv-title';
    appendHighlighted(title, conversation.title || '未命名对话', state.query);
    head.append(title);
    node.append(head);

    const meta = document.createElement('div');
    meta.className = 'conv-meta';
    meta.textContent = `${formatDate(conversation.updatedAt) || '未知时间'} · ${conversation.messageCount || 0} 条`;
    node.append(meta);

    if (searching && entry.matches?.length) {
      const p = document.createElement('p');
      p.className = 'conv-snippet';
      appendHighlighted(p, entry.matches[0].snippet || '', state.query);
      node.append(p);
    }

    const select = () => selectConversation(conversation.id);
    node.addEventListener('click', select);
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') select();
    });

    list.append(node);
  }
}

/* ---------------------------------------------------------------- detail */

function renderDetail() {
  const root = $('detail');
  root.textContent = '';

  if (!state.conversation) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML =
      '选择左侧的一个对话查看内容，<br />或者直接在左边搜索你问过的问题。';
    root.append(empty);
    return;
  }

  const { conversation, messages } = state;
  const inner = document.createElement('div');
  inner.className = 'detail-inner';

  const head = document.createElement('div');
  head.className = 'detail-head';

  const title = document.createElement('h1');
  title.className = 'detail-title';
  title.textContent = conversation.title || '未命名对话';
  head.append(title);

  const meta = document.createElement('div');
  meta.className = 'detail-meta';
  meta.append(badge(conversation.platform));
  meta.append(
    document.createTextNode(
      `${formatDate(conversation.updatedAt) || '未知时间'} · ${messages.length} 条消息`,
    ),
  );

  const actions = document.createElement('div');
  actions.className = 'detail-actions';

  if (conversation.url) {
    const open = document.createElement('button');
    open.textContent = '原始对话';
    open.addEventListener('click', () => chrome.tabs.create({ url: conversation.url }));
    actions.append(open);
  }

  const exportBtn = document.createElement('button');
  exportBtn.textContent = '导出 Markdown';
  exportBtn.addEventListener('click', () => exportConversation(conversation.id));
  actions.append(exportBtn);

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'danger';
  deleteBtn.textContent = '删除';
  deleteBtn.addEventListener('click', () => removeConversation(conversation));
  actions.append(deleteBtn);

  meta.append(actions);
  head.append(meta);
  inner.append(head);

  for (const message of messages) {
    const block = document.createElement('article');
    block.className = `msg ${message.role}`;

    const msgHead = document.createElement('div');
    msgHead.className = 'msg-head';
    msgHead.textContent =
      message.role === 'user' ? '我' : message.role === 'system' ? 'System' : 'AI';
    if (message.model) msgHead.append(document.createTextNode(` · ${message.model}`));
    if (message.timestamp) {
      msgHead.append(document.createTextNode(` · ${formatDate(message.timestamp)}`));
    }
    block.append(msgHead);

    const body = document.createElement('div');
    body.className = 'msg-body';
    if (state.query.trim()) {
      appendHighlighted(body, message.content, state.query);
    } else {
      body.textContent = message.content;
    }
    block.append(body);

    inner.append(block);
  }

  root.append(inner);

  const firstMark = root.querySelector('mark');
  if (firstMark && state.query.trim()) {
    firstMark.classList.add('current');
    firstMark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

async function selectConversation(id) {
  state.selectedId = id;
  const result = await send({ type: 'getConversation', id });
  if (!result?.ok || !result.conversation) {
    toast('读取对话失败', true);
    return;
  }
  state.conversation = result.conversation;
  state.messages = result.messages || [];
  renderDetail();
  renderSelectionMarks();
  history.replaceState(null, '', `?id=${encodeURIComponent(id)}`);
}

function renderSelectionMarks() {
  // Re-render list so aria-selected reflects the current conversation.
  renderList(state.hits, { searching: state.query.trim().length > 0 });
}

/* ------------------------------------------------------------------ data */

async function refreshStats() {
  const stats = await send({ type: 'stats' });
  if (!stats?.ok) return;
  state.platforms = Object.keys(stats.byPlatform || {}).sort();
  $('stats').textContent = `${stats.conversations} 个对话 · ${stats.messages} 条消息`;
  renderChips();
}

async function refreshList() {
  const query = state.query.trim();
  const meta = $('meta');

  if (!query) {
    const result = await send({
      type: 'listConversations',
      options: { limit: 200, platform: state.platform },
    });
    if (!result?.ok) {
      toast(result?.error || '读取失败', true);
      return;
    }
    state.hits = result.conversations.map((conversation) => ({
      conversation,
      matches: [],
    }));
    meta.textContent = result.total ? `共 ${result.total} 个对话` : '';
    renderList(state.hits, { searching: false });
    return;
  }

  meta.textContent = '搜索中…';
  const result = await send({
    type: 'search',
    query,
    options: { limit: 100, platform: state.platform },
  });
  if (!result?.ok) {
    meta.textContent = '';
    toast(result?.error || '搜索失败', true);
    return;
  }
  state.hits = result.hits;
  meta.textContent = result.total
    ? `${result.total} 个对话命中${result.total > result.hits.length ? `，显示前 ${result.hits.length} 个` : ''}`
    : '没有命中';
  renderList(state.hits, { searching: true });
}

let debounceTimer;
function scheduleRefresh() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(refreshList, 170);
}

/* --------------------------------------------------------------- actions */

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportConversation(id) {
  const result = await send({ type: 'export', kind: 'conversation-markdown', conversationId: id });
  if (!result?.ok) {
    toast(result?.error || '导出失败', true);
    return;
  }
  download(result.filename, result.content, result.mime);
  toast('已导出 Markdown');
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
  toast(
    result.mode === 'backup'
      ? `恢复 ${result.conversations} 个对话 / ${result.messages} 条消息`
      : `导入 ${result.conversations} 个对话，新增 ${result.inserted} 条`,
  );
  await refreshStats();
  await refreshList();
}

async function removeConversation(conversation) {
  const ok = confirm(`确定删除「${conversation.title}」？此操作不可撤销。`);
  if (!ok) return;
  const result = await send({ type: 'deleteConversation', id: conversation.id });
  if (!result?.ok) {
    toast(result?.error || '删除失败', true);
    return;
  }
  state.conversation = null;
  state.messages = [];
  state.selectedId = null;
  renderDetail();
  await refreshStats();
  await refreshList();
  toast('已删除');
}

/* -------------------------------------------------------------- settings */

async function openSettings() {
  const result = await send({ type: 'settings:get' });
  if (result?.ok) {
    $('setAutoCapture').checked = Boolean(result.settings.autoCapture);
    $('setSystem').checked = Boolean(result.settings.captureSystemPrompts);
    $('setMaxMessages').value = String(result.settings.maxMessagesPerConversation);
  }
  $('settingsDialog').showModal();
}

async function saveSetting(patch) {
  await send({ type: 'settings:set', patch });
}

/* ------------------------------------------------------------------ wire */

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'archive-updated') return;
  (async () => {
    await refreshStats();
    await refreshList();
    if (state.selectedId) {
      const result = await send({ type: 'getConversation', id: state.selectedId });
      state.conversation = result.conversation || null;
      state.messages = result.messages || [];
      if (!state.conversation) state.selectedId = null;
      renderDetail();
    }
  })().catch((error) => toast(error.message, true));
});

$('q').addEventListener('input', (event) => {
  state.query = event.target.value;
  scheduleRefresh();
});

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    $('q').focus();
    $('q').select();
  }
});

$('exportAllBtn').addEventListener('click', exportAll);
$('importBtn').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) await importFile(file);
});

$('settingsBtn').addEventListener('click', openSettings);
$('setAutoCapture').addEventListener('change', (e) => saveSetting({ autoCapture: e.target.checked }));
$('setSystem').addEventListener('change', (e) =>
  saveSetting({ captureSystemPrompts: e.target.checked }),
);
$('setMaxMessages').addEventListener('change', (e) =>
  saveSetting({ maxMessagesPerConversation: Number(e.target.value) || 0 }),
);
$('wipeBtn').addEventListener('click', async () => {
  if (!confirm('这会清空本机保存的所有对话，且无法恢复。确定？')) return;
  await send({ type: 'wipe' });
  state.conversation = null;
  state.messages = [];
  state.selectedId = null;
  renderDetail();
  await refreshStats();
  await refreshList();
  $('settingsDialog').close();
  toast('已清空');
});

(async function init() {
  await refreshStats();
  await refreshList();

  const id = new URLSearchParams(location.search).get('id');
  if (id) await selectConversation(id);

  $('q').focus();
})();
