/**
 * Best-effort extraction of a message list from an unknown API response.
 *
 * We cannot hard-code every provider's response shape (they change without
 * notice, and some endpoints are undocumented), so the network hook forwards
 * raw JSON and this module sniffs for the most message-like array inside it.
 * Per-site quirks are handled afterwards by normalize.js, which understands
 * role aliases and nested content blocks.
 */

const ROLE_KEYS = [
  'role',
  'sender',
  'author',
  'from',
  'is_user',
  'isUser',
  'is_user_message',
  'message_role',
];

const CONTENT_KEYS = [
  'content',
  'text',
  'message',
  'parts',
  'body',
  'markdown',
  'answer',
];

const TITLE_KEYS = ['title', 'name', 'chat_name', 'conversation_title', 'subject'];
const CONV_ID_KEYS = [
  'chat_session_id',
  'conversation_id',
  'chat_id',
  'session_id',
  'thread_id',
  'dialog_id',
];

function hasAnyKey(object, keys) {
  return keys.some((key) => key in object);
}

export function looksLikeMessageItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  return hasAnyKey(item, ROLE_KEYS) && hasAnyKey(item, CONTENT_KEYS);
}

/**
 * Walk an arbitrary JSON value and collect every array that plausibly
 * represents a list of chat messages.
 */
export function findMessageArrays(node, state) {
  const ctx = state || { depth: 0, out: [], seen: new Set(), maxDepth: 14 };
  if (!node || typeof node !== 'object') return ctx.out;
  if (ctx.depth > ctx.maxDepth) return ctx.out;
  if (ctx.seen.has(node)) return ctx.out;
  ctx.seen.add(node);

  if (Array.isArray(node)) {
    if (node.length > 0) {
      const messageLike = node.filter(looksLikeMessageItem).length;
      if (messageLike >= 2 && messageLike / node.length >= 0.7) {
        ctx.out.push(node);
      }
    }
    for (const item of node) {
      findMessageArrays(item, { ...ctx, depth: ctx.depth + 1 });
    }
    return ctx.out;
  }

  for (const value of Object.values(node)) {
    findMessageArrays(value, { ...ctx, depth: ctx.depth + 1 });
  }
  return ctx.out;
}

export function pickBestMessageArray(arrays) {
  if (!arrays || arrays.length === 0) return null;
  return arrays.reduce((best, current) =>
    current.length > best.length ? current : best,
  );
}

function deepFindString(node, keys, depth = 0, seen = new Set()) {
  if (!node || typeof node !== 'object' || depth > 8 || seen.has(node)) return null;
  seen.add(node);
  if (!Array.isArray(node)) {
    for (const key of keys) {
      const value = node[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (typeof value === 'number') return String(value);
    }
  }
  const values = Array.isArray(node) ? node : Object.values(node);
  for (const value of values) {
    const found = deepFindString(value, keys, depth + 1, seen);
    if (found) return found;
  }
  return null;
}

/**
 * Conversation ids are usually *not* at the top level: DeepSeek nests it as
 * `chat_session.id`, others use `conversation.id`. Look for an explicit
 * `*_id` field first, then for an `id` inside an object whose key names it as
 * a session/conversation/thread.
 */
const CONV_PARENT_KEY = /(chat_session|conversation|thread|dialog|session)/i;

function findConversationId(node, depth = 0, seen = new Set()) {
  if (!node || typeof node !== 'object' || depth > 8 || seen.has(node)) return null;
  seen.add(node);

  if (!Array.isArray(node)) {
    for (const [key, value] of Object.entries(node)) {
      if (
        CONV_ID_KEYS.includes(key) &&
        (typeof value === 'string' || typeof value === 'number') &&
        String(value).trim()
      ) {
        return String(value).trim();
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (!CONV_PARENT_KEY.test(key)) continue;
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const id = value.id ?? value.session_id ?? value.chat_id;
      if ((typeof id === 'string' || typeof id === 'number') && String(id).trim()) {
        return String(id).trim();
      }
    }
  }

  const values = Array.isArray(node) ? node : Object.values(node);
  for (const value of values) {
    const found = findConversationId(value, depth + 1, seen);
    if (found) return found;
  }
  return null;
}

/**
 * @param {unknown} payload parsed JSON body
 * @returns {{messages: unknown[]|null, title: string|null, platformConvId: string|null}}
 */
export function extractFromPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { messages: null, title: null, platformConvId: null };
  }
  const arrays = findMessageArrays(payload);
  const messages = pickBestMessageArray(arrays);
  return {
    messages,
    title: deepFindString(payload, TITLE_KEYS),
    platformConvId: findConversationId(payload),
  };
}
