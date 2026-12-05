/**
 * Turns heterogeneous captures (network responses, DOM scrapes, manual
 * selections, imports) into one canonical shape:
 *
 *   { conversation: {...}, messages: [{...}] }
 *
 * Everything here is pure so it can be unit-tested without a browser.
 */

import { hashString } from './hash.js';

const USER_ROLES = new Set(['user', 'human', 'customer', 'me', 'USER'.toLowerCase()]);
const ASSISTANT_ROLES = new Set(['assistant', 'ai', 'bot', 'model', 'assistant', 'chatbot']);
const SYSTEM_ROLES = new Set(['system', 'developer', 'tool', 'function']);

export function coerceRole(value) {
  if (typeof value === 'boolean') return value ? 'user' : 'assistant';
  const raw = String(value ?? '').trim().toLowerCase();
  if (USER_ROLES.has(raw)) return 'user';
  if (ASSISTANT_ROLES.has(raw)) return 'assistant';
  if (SYSTEM_ROLES.has(raw)) return 'system';
  return 'unknown';
}

const CONTENT_KEYS = ['text', 'content', 'value', 'markdown', 'parts', 'body'];

/**
 * Content may be a string, an array of blocks, or a nested object such as
 * `{ content: { text: "..." } }`. Thinking / reasoning fields are skipped on
 * purpose: they are noisy and the user rarely searches for them.
 */
export function extractContent(value, depth = 0) {
  if (value == null || depth > 6) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => extractContent(item, depth + 1))
      .filter(Boolean)
      .join('\n');
  }
  if (typeof value === 'object') {
    for (const key of CONTENT_KEYS) {
      if (key in value) {
        const text = extractContent(value[key], depth + 1);
        if (text) return text;
      }
    }
  }
  return '';
}

function pickNumber(object, keys) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  }
  return null;
}

/** Unix seconds and milliseconds both appear in the wild. */
function toMillis(value) {
  if (value == null) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
}

function pickString(object, keys) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function cleanTitle(title) {
  if (!title) return null;
  const collapsed = String(title).replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  return collapsed.length > 120 ? `${collapsed.slice(0, 117)}...` : collapsed;
}

/** Strip query/hash so the same conversation always hashes identically. */
function stableUrl(url) {
  if (!url) return '';
  try {
    const parsed = new URL(String(url));
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(url);
  }
}

/**
 * A path like /a/chat/s/<id>, /chat/<id> or /c/<id> identifies the
 * conversation. A bare "/" or "/chat" is a *new* chat and must not become a
 * shared bucket for every conversation started from it.
 */
function urlPathKey(url) {
  if (!url) return null;
  try {
    const segments = new URL(String(url)).pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    return `/${segments.join('/')}`;
  } catch {
    return null;
  }
}

function deriveTitle(messages) {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim());
  const seed = (firstUser || messages[0])?.content || '';
  const oneLine = seed.replace(/\s+/g, ' ').trim();
  if (!oneLine) return '未命名对话';
  return oneLine.length > 40 ? `${oneLine.slice(0, 40)}...` : oneLine;
}

/**
 * @param {unknown[]} rawMessages
 * @param {{capturedAt?: number, keepSystem?: boolean}} [options]
 */
export function normalizeMessages(rawMessages, options = {}) {
  const capturedAt = options.capturedAt ?? Date.now();
  const keepSystem = options.keepSystem ?? false;
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const out = [];

  list.forEach((raw, index) => {
    let item = raw;
    if (typeof item === 'string') item = { role: 'unknown', content: item };
    if (!item || typeof item !== 'object') return;

    let role = coerceRole(
      item.role ?? item.sender ?? item.author ?? item.is_user ?? item.isUser ?? item.from,
    );
    if (role === 'unknown') {
      // Alternating fallback works for providers that omit the role field.
      role = index % 2 === 0 ? 'user' : 'assistant';
    }
    if (role === 'system' && !keepSystem) return;

    const content = extractContent(
      item.content ?? item.text ?? item.message ?? item.parts ?? item.answer ?? '',
    ).trim();
    if (!content) return;

    const timestamp =
      toMillis(
        pickNumber(item, ['timestamp', 'created_at', 'create_time', 'inserted_at', 'createdAt']),
      ) ?? null;

    out.push({
      role,
      content,
      timestamp,
      model: pickString(item, ['model', 'model_name', 'modelName', 'model_id']),
      sourceId: pickString(item, ['id', 'message_id', 'msg_id', 'uuid', 'messageId']),
      seq: Number.isInteger(item.seq) && item.seq >= 0 ? item.seq : index,
    });
  });

  return out;
}

/**
 * @param {{platform?: string, url?: string, title?: string,
 *   platformConvId?: string, messages?: unknown[],
 *   source?: string, capturedAt?: number}} payload
 * @param {{capturedAt?: number, keepSystem?: boolean}} [options]
 */
export function normalizeCapture(payload, options = {}) {
  if (!payload || typeof payload !== 'object') return null;
  const capturedAt = payload.capturedAt ?? options.capturedAt ?? Date.now();
  const platform = String(payload.platform || 'unknown');

  const messages = normalizeMessages(payload.messages || [], {
    capturedAt,
    keepSystem: options.keepSystem ?? false,
  });
  if (messages.length === 0) return null;

  const platformConvId = payload.platformConvId ? String(payload.platformConvId) : null;

  // Identity precedence:
  //   1. a real conversation path in the URL (stable across every capture)
  //   2. an explicit id from an import or adapter
  //   3. Google AI: one bucket per query (every search URL is just /search)
  //   4. a hash of the query-less URL, then the title, then the first message
  const pathKey = urlPathKey(payload.url);
  let conversationId;
  if (platform === 'google-ai-mode') {
    // Unlike Overview's query buckets, follow-ups belong to one AI Mode
    // thread. Google keeps mtid across follow-ups while mstk rotates.
    let threadId;
    try { threadId = new URL(payload.url).searchParams.get('mtid'); } catch { /* imports may omit URL */ }
    const firstQuery = messages.find((m) => m.role === 'user')?.content || payload.title || messages[0].content;
    conversationId = `${platform}:${platformConvId || (threadId ? `thread:${threadId}` : `q:${hashString(firstQuery)}`)}`;
  } else if (pathKey) {
    conversationId = `${platform}:${pathKey}`;
  } else if (platformConvId) {
    conversationId = `${platform}:${platformConvId}`;
  } else if (platform === 'google-ai' && payload.title) {
    conversationId = `${platform}:q:${hashString(payload.title)}`;
  } else {
    // A bare "/" or "/chat" URL is shared by every new conversation, so the
    // first message must participate in the key or they would all collapse
    // into one record.
    conversationId = `${platform}:${hashString(
      `${stableUrl(payload.url)}|${payload.title || ''}|${messages[0].content}`,
    )}`;
  }

  const timestamps = messages.map((m) => m.timestamp).filter(Boolean);
  const createdAt = timestamps.length ? Math.min(...timestamps) : capturedAt;
  const updatedAt = timestamps.length ? Math.max(...timestamps) : capturedAt;

  const conversation = {
    id: conversationId,
    platform,
    platformConvId,
    title: cleanTitle(payload.title) || deriveTitle(messages),
    url: payload.url || null,
    createdAt,
    updatedAt,
    source: payload.source || 'network',
    messageCount: messages.length,
  };

  const normalizedMessages = messages.map((message) => {
    const stableKey = message.sourceId
      ? `id:${message.sourceId}`
      : `h:${hashString(`${message.role}\u0000${message.content}`)}`;
    return {
      ...message,
      id: `${conversationId}|${stableKey}`,
      convId: conversationId,
      platform,
    };
  });

  return { conversation, messages: normalizedMessages };
}
