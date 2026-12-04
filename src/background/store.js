/**
 * Ingest pipeline: capture payload -> normalised conversation + messages ->
 * IndexedDB, with idempotent merging.
 *
 * Re-capturing the same conversation is expected (every time you open it, the
 * page refetches its history). Message ids are content/ID derived, so a second
 * capture only adds genuinely new turns.
 */

import { normalizeCapture } from '../shared/normalize.js';
import { tokenizeDocument } from '../shared/tokenize.js';
import { DEFAULT_SETTINGS } from '../shared/constants.js';
import * as db from './db.js';

export async function getSettings() {
  const stored = await db.getMeta('settings', null);
  return { ...DEFAULT_SETTINGS, ...(stored || {}) };
}

export async function updateSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await db.setMeta('settings', next);
  return next;
}

function isPlaceholderTitle(title) {
  return !title || title === '未命名对话';
}

function mergeTitle(existingTitle, incomingTitle) {
  if (isPlaceholderTitle(incomingTitle)) return existingTitle;
  if (isPlaceholderTitle(existingTitle)) return incomingTitle;
  if (incomingTitle.length > existingTitle.length) return incomingTitle;
  return existingTitle;
}

function minDefined(a, b) {
  const values = [a, b].filter((v) => Number.isFinite(v) && v > 0);
  return values.length ? Math.min(...values) : null;
}

function maxDefined(a, b) {
  const values = [a, b].filter((v) => Number.isFinite(v) && v > 0);
  return values.length ? Math.max(...values) : null;
}

/**
 * @param {object} payload see shared/normalize.js normalizeCapture
 */
export async function ingestCapture(payload) {
  const settings = await getSettings();
  const normalized = normalizeCapture(payload, {
    keepSystem: settings.captureSystemPrompts,
  });
  if (!normalized) {
    return { ok: false, reason: 'empty', inserted: 0, conversationId: null };
  }

  let { conversation, messages } = normalized;

  const limit = settings.maxMessagesPerConversation || 0;
  if (limit > 0 && messages.length > limit) {
    messages = messages.slice(-limit);
  }

  const existing = await db.getConversation(conversation.id);
  if (existing) {
    conversation = {
      ...existing,
      ...conversation,
      title: mergeTitle(existing.title, conversation.title),
      url: conversation.url || existing.url,
      createdAt: minDefined(existing.createdAt, conversation.createdAt),
      updatedAt: maxDefined(existing.updatedAt, conversation.updatedAt),
      // Keep the richer source label: a later DOM scrape should not downgrade
      // a conversation that was first captured from a structured API.
      source: existing.source === 'network' ? 'network' : conversation.source,
    };
  }

  const before = await db.countMessagesByConv(conversation.id);

  const prepared = messages.map((message) => ({
    ...message,
    tokens: tokenizeDocument(message.content),
  }));

  const BATCH = 400;
  for (let i = 0; i < prepared.length; i += BATCH) {
    await db.putMessages(prepared.slice(i, i + BATCH));
  }

  const after = await db.countMessagesByConv(conversation.id);
  conversation.messageCount = after;
  conversation.lastCapturedAt = Date.now();

  await db.putConversation(conversation);

  await db.patchMeta({
    lastCaptureAt: conversation.lastCapturedAt,
  });

  return {
    ok: true,
    conversationId: conversation.id,
    inserted: Math.max(0, after - before),
    total: after,
    title: conversation.title,
  };
}

export async function getConversationWithMessages(id) {
  const conversation = await db.getConversation(id);
  if (!conversation) return null;
  const messages = await db.getMessagesByConv(id);
  messages.sort(
    (a, b) => (a.timestamp || 0) - (b.timestamp || 0) || (a.seq || 0) - (b.seq || 0),
  );
  return { conversation, messages };
}

export async function stats() {
  const [conversations, messages, lastCaptureAt] = await Promise.all([
    db.countConversations(),
    db.countMessages(),
    db.getMeta('lastCaptureAt', null),
  ]);
  const all = await db.getAllConversations();
  const byPlatform = {};
  for (const conversation of all) {
    byPlatform[conversation.platform] = (byPlatform[conversation.platform] || 0) + 1;
  }
  return { conversations, messages, byPlatform, lastCaptureAt };
}
