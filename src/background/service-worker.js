import {
  ingestCapture,
  getSettings,
  updateSettings,
  getConversationWithMessages,
  stats,
} from './store.js';
import { search } from './search-service.js';
import { parseImportFile } from './importers.js';
import * as db from './db.js';
import { extractFromPayload } from '../shared/payload.js';
import { tokenizeDocument } from '../shared/tokenize.js';
import { buildBackup, conversationToMarkdown, conversationsToMarkdown } from '../shared/format.js';
import { DEFAULT_SETTINGS } from '../shared/constants.js';

function notifyArchiveUpdated() {
  chrome.runtime.sendMessage({ type: 'archive-updated' }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await db.getMeta('settings', null);
  if (!existing) await db.setMeta('settings', DEFAULT_SETTINGS);

  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch {
    // sidePanel is unavailable on older Chromium; the dashboard still works.
  }

  chrome.contextMenus?.removeAll?.(() => {
    chrome.contextMenus.create({
      id: 'aikb-save-selection',
      title: '存到 AI 对话档案',
      contexts: ['selection'],
    });
  });
});

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'aikb-save-selection' || !info.selectionText) return;
  const query = new URL(tab?.url || 'https://unknown').searchParams.get('q');
  const result = await ingestCapture({
    platform: 'google-ai',
    source: 'manual',
    title: query || tab?.title || '网页摘录',
    url: tab?.url || null,
    messages: [{ role: 'assistant', content: info.selectionText }],
  });
  if (result.ok) notifyArchiveUpdated();
});

chrome.action?.onClicked?.addListener?.(() => {
  // Only reached if sidePanel.setPanelBehavior failed.
  openDashboard();
});

function openDashboard() {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/dashboard.html') });
}

async function handleExport(message) {
  const kind = message.kind || 'backup';
  if (kind === 'conversation-markdown') {
    const entry = await getConversationWithMessages(message.conversationId);
    if (!entry) throw new Error('对话不存在');
    return {
      filename: `${entry.conversation.title || 'conversation'}.md`,
      mime: 'text/markdown',
      content: conversationToMarkdown(entry.conversation, entry.messages),
    };
  }

  if (kind === 'all-markdown') {
    const conversations = await db.getAllConversations();
    const entries = [];
    for (const conversation of conversations) {
      const messages = await db.getMessagesByConv(conversation.id);
      messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0) || (a.seq || 0) - (b.seq || 0));
      entries.push({ conversation, messages });
    }
    return {
      filename: `ai-chat-archive-${new Date().toISOString().slice(0, 10)}.md`,
      mime: 'text/markdown',
      content: conversationsToMarkdown(entries),
    };
  }

  const conversations = await db.getAllConversations();
  const messages = await db.getAllMessages();
  return {
    filename: `ai-chat-archive-backup-${new Date().toISOString().slice(0, 10)}.json`,
    mime: 'application/json',
    content: JSON.stringify(buildBackup({ conversations, messages }), null, 2),
  };
}

async function handleImport(message) {
  const parsed = parseImportFile(message.text, message.filename || 'import');

  if (parsed.mode === 'backup') {
    const conversations = parsed.backup.conversations || [];
    const messages = parsed.backup.messages || [];
    for (const conversation of conversations) {
      await db.putConversation(conversation);
    }
    const BATCH = 400;
    for (let i = 0; i < messages.length; i += BATCH) {
      // Older / hand-edited backups may lack the token array; rebuild it so
      // restored messages are still searchable instead of being dropped.
      const chunk = messages.slice(i, i + BATCH).map((message) => ({
        ...message,
        tokens:
          Array.isArray(message.tokens) && message.tokens.length > 0
            ? message.tokens
            : tokenizeDocument(message.content || ''),
      }));
      await db.putMessages(chunk);
    }
    return {
      mode: 'backup',
      conversations: conversations.length,
      messages: messages.length,
    };
  }

  let imported = 0;
  let inserted = 0;
  for (const capture of parsed.captures) {
    const result = await ingestCapture(capture);
    if (result.ok) {
      imported += 1;
      inserted += result.inserted;
    }
  }
  return { mode: 'captures', detected: parsed.detected, conversations: imported, inserted };
}

async function handleMessage(message) {
  switch (message?.type) {
    case 'ping':
      return { ok: true, pong: Date.now() };

    case 'capture':
      return { ok: true, ...(await ingestCapture(message.payload)) };

    case 'capture-dom-auto': {
      const settings = await getSettings();
      if (!settings.autoCapture) return { ok: false, reason: 'auto-capture-disabled' };
      return ingestCapture(message.payload);
    }

    case 'capture-raw': {
      const settings = await getSettings();
      if (!settings.autoCapture) return { ok: false, reason: 'auto-capture-disabled' };

      let parsed;
      try {
        parsed = JSON.parse(message.text);
      } catch {
        return { ok: false, reason: 'invalid-json' };
      }
      const extracted = extractFromPayload(parsed);
      if (!extracted.messages || extracted.messages.length === 0) {
        return { ok: false, reason: 'no-messages' };
      }
      // Deliberately ignore payload-derived conversation ids: a guessed id from
      // an unrelated field could merge two different conversations. The URL is
      // the only stable identity we can trust here.
      return {
        ok: true,
        ...(await ingestCapture({
          platform: message.platform,
          url: message.href || message.url,
          title: extracted.title,
          messages: extracted.messages,
          source: 'network',
        })),
      };
    }

    case 'search':
      return { ok: true, ...(await search(message.query, message.options)) };

    case 'getConversation':
      return { ok: true, ...((await getConversationWithMessages(message.id)) || {}) };

    case 'listConversations':
      return {
        ok: true,
        conversations: await db.listConversations(message.options || {}),
        total: await db.countConversations(),
      };

    case 'deleteConversation':
      await db.deleteConversation(message.id);
      return { ok: true };

    case 'stats':
      return { ok: true, ...(await stats()) };

    case 'settings:get':
      return { ok: true, settings: await getSettings() };

    case 'settings:set':
      return { ok: true, settings: await updateSettings(message.patch || {}) };

    case 'export':
      return { ok: true, ...(await handleExport(message)) };

    case 'import':
      return { ok: true, ...(await handleImport(message)) };

    case 'openDashboard':
      openDashboard();
      return { ok: true };

    case 'wipe':
      await db.wipeAll();
      await db.setMeta('settings', DEFAULT_SETTINGS);
      return { ok: true };

    default:
      return { ok: false, error: `unknown message type: ${message?.type}` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'archive-updated') return false;
  handleMessage(message, sender)
    .then((result) => {
      sendResponse(result);
      if (result?.ok && ['capture', 'capture-raw', 'capture-dom-auto', 'import', 'deleteConversation', 'wipe'].includes(message?.type)) {
        notifyArchiveUpdated();
      }
    })
    .catch((error) => {
      console.error('[ai-chat-archive]', error);
      sendResponse({ ok: false, error: String(error?.message || error) });
    });
  return true;
});
