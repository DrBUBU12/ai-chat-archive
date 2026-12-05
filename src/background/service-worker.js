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
import { DEFAULT_SETTINGS, platformFromHost } from '../shared/constants.js';
import { t, setLanguage, normalizeLanguage } from '../shared/i18n.js';

function notifyArchiveUpdated() {
  chrome.runtime.sendMessage({ type: 'archive-updated' }).catch(() => {});
}

/* ------------------------------------------------------------- language */

// Keep the worker's module language in sync for context-menu / error text.
getSettings()
  .then((settings) => setLanguage(settings.language))
  .catch(() => {});

function syncContextMenu(language) {
  if (!chrome.contextMenus?.removeAll) return;
  const lang = normalizeLanguage(language);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'aikb-save-selection',
      title: t('context.saveSelection', null, lang),
      contexts: ['selection'],
    });
  });
}

async function broadcastLanguage(language) {
  const message = { type: 'language-changed', language };
  chrome.runtime.sendMessage(message).catch(() => {});
  try {
    const tabs = await chrome.tabs.query({ url: 'https://www.google.com/*' });
    for (const tab of tabs || []) {
      if (tab.id) chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  } catch {
    // tabs API is unavailable in tests / restricted contexts.
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await db.getMeta('settings', null);
  if (!existing) await db.setMeta('settings', DEFAULT_SETTINGS);

  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch {
    // sidePanel is unavailable on older Chromium; the dashboard still works.
  }

  const settings = await getSettings();
  setLanguage(settings.language);
  syncContextMenu(settings.language);
});

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'aikb-save-selection' || !info.selectionText) return;
  const settings = await getSettings();
  const pageUrl = new URL(tab?.url || 'https://unknown');
  const query = pageUrl.searchParams.get('q');
  const platform = pageUrl.hostname === 'www.google.com' && pageUrl.searchParams.get('udm') === '50'
    ? 'google-ai-mode' : platformFromHost(pageUrl.hostname) || 'google-ai';
  const result = await ingestCapture({
    platform,
    source: 'manual',
    title: query || tab?.title || t('common.webExcerpt', null, settings.language),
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
  const settings = await getSettings();
  if (kind === 'conversation-markdown') {
    const entry = await getConversationWithMessages(message.conversationId);
    if (!entry) throw new Error(t('error.conversationNotFound', null, settings.language));
    return {
      filename: `${entry.conversation.title || 'conversation'}.md`,
      mime: 'text/markdown',
      content: conversationToMarkdown(entry.conversation, entry.messages, settings.language),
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
      content: conversationsToMarkdown(entries, settings.language),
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
  const settings = await getSettings();
  const parsed = parseImportFile(message.text, message.filename || 'import', settings.language);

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

    case 'settings:set': {
      const settings = await updateSettings(message.patch || {});
      if (message.patch?.language) {
        setLanguage(settings.language);
        syncContextMenu(settings.language);
        await broadcastLanguage(settings.language);
      }
      return { ok: true, settings };
    }

    case 'export':
      return { ok: true, ...(await handleExport(message)) };

    case 'import':
      return { ok: true, ...(await handleImport(message)) };

    case 'openDashboard':
      openDashboard();
      return { ok: true };

    case 'wipe': {
      const current = await getSettings();
      await db.wipeAll();
      const settings = { ...DEFAULT_SETTINGS, language: current.language };
      await db.setMeta('settings', settings);
      return { ok: true, settings };
    }

    default:
      return { ok: false, error: `unknown message type: ${message?.type}` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'archive-updated' || message?.type === 'language-changed') return false;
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
