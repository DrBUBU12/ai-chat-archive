/**
 * Import support.
 *
 * Three formats are recognised:
 *   - this extension's own backup      { format: "ai-chat-archive", ... }
 *   - ChatGPT export                   [{ title, mapping: { id: { message } } }]
 *   - a plain message list             [{ role, content }, ...]  (JSON or JSONL)
 *
 * The DOM/network capture path is expected to cover day-to-day use; import
 * exists to backfill history and to restore a backup on a new machine.
 */

import { hashString } from '../shared/hash.js';
import { normalizeCapture } from '../shared/normalize.js';
import { t } from '../shared/i18n.js';

function safeParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error };
  }
}

function parseJsonLines(text) {
  const items = [];
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parsed = safeParse(trimmed);
    if (parsed.ok) items.push(parsed.value);
  }
  return items;
}

export function isBackup(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      value.format === 'ai-chat-archive' &&
      Array.isArray(value.messages),
  );
}

/** ChatGPT's conversations.json -> array of linear message lists. */
export function parseChatGPTExport(value) {
  const list = Array.isArray(value) ? value : value?.conversations;
  if (!Array.isArray(list)) return [];

  return list
    .map((conversation) => {
      const mapping = conversation?.mapping || {};
      const messages = [];
      for (const node of Object.values(mapping)) {
        const message = node?.message;
        if (!message) continue;
        const parts = message.content?.parts;
        const content = Array.isArray(parts)
          ? parts.filter((p) => typeof p === 'string').join('\n')
          : message.content?.text;
        if (!content) continue;
        messages.push({
          role: message.author?.role,
          content,
          id: message.id,
          timestamp: message.create_time,
        });
      }
      messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      if (messages.length === 0) return null;
      return {
        platform: 'imported',
        source: 'import',
        title: conversation.title || null,
        url: null,
        platformConvId: conversation.id ? `chatgpt-${conversation.id}` : null,
        messages,
      };
    })
    .filter(Boolean);
}

/** A bare message array (role/content) becomes a single imported conversation. */
export function parsePlainMessages(items, { title, filename, language } = {}) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const normalized = normalizeCapture({
    platform: 'imported',
    source: 'import',
    title: title || filename || t('import.plainTitle', null, language),
    url: null,
    platformConvId: filename ? `file-${hashString(filename)}` : null,
    messages: items,
  });
  if (!normalized) return [];
  return [
    {
      platform: 'imported',
      source: 'import',
      title: normalized.conversation.title,
      url: null,
      platformConvId: normalized.conversation.platformConvId,
      messages: items,
    },
  ];
}

/**
 * @param {string} text
 * @param {string} filename
 * @returns {{mode: 'backup', backup: object} |
 *           {mode: 'captures', captures: object[], detected: string}}
 */
export function parseImportFile(text, filename = 'import', language) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error(t('import.emptyFile', null, language));

  let parsed = safeParse(trimmed);

  if (!parsed.ok) {
    const lines = parseJsonLines(trimmed);
    if (lines.length === 0) throw new Error(t('import.unparseable', null, language));
    parsed = { ok: true, value: lines };
  }

  const value = parsed.value;

  if (isBackup(value)) {
    return { mode: 'backup', backup: value };
  }

  if (Array.isArray(value) && value.length > 0 && value[0]?.mapping) {
    return {
      mode: 'captures',
      detected: t('import.chatgptExport', null, language),
      captures: parseChatGPTExport(value),
    };
  }

  if (Array.isArray(value) && value.length > 0 && value.every((v) => v && typeof v === 'object')) {
    const looksLikeMessages =
      value.some((v) => 'role' in v || 'content' in v || 'text' in v);
    if (looksLikeMessages) {
      return {
        mode: 'captures',
        detected: t('import.messageList', null, language),
        captures: parsePlainMessages(value, { filename, language }),
      };
    }
  }

  throw new Error(t('import.unknownFormat', null, language));
}
