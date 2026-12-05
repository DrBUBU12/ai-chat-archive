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
// Serialize ingestion: network and DOM snapshots can arrive simultaneously.
let ingestQueue = Promise.resolve();
export function ingestCapture(payload) {
  const result = ingestQueue.then(() => ingestOne(payload));
  ingestQueue = result.catch(() => {});
  return result;
}

async function ingestOne(payload) {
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

  const storedMessages = await db.getMessagesByConv(conversation.id);
  const before = storedMessages.length;
  const used = new Set();

  const prepared = messages.map((message) => {
    // A provider id and a DOM id can describe the same turn. Match its position
    // and text once, preserving repeated identical turns at other positions.
    const sameId = storedMessages.find((old) => old.id === message.id ||
      (message.sourceId && (old.sourceId === message.sourceId || old.sourceIds?.includes(message.sourceId))));
    const sameTurn = sameId || storedMessages.find((old) =>
      !used.has(old.id) && old.seq === message.seq &&
      old.role === message.role && old.content === message.content,
    );
    if (sameTurn) used.add(sameTurn.id);
    return {
      ...message,
      id: sameTurn?.id || message.id,
      sourceIds: [...new Set([...(sameTurn?.sourceIds || []), sameTurn?.sourceId, message.sourceId].filter(Boolean))],
      timestamp: message.timestamp ?? sameTurn?.timestamp ?? null,
      tokens: tokenizeDocument(message.content),
    };
  });

  const BATCH = 400;
  for (let i = 0; i < prepared.length; i += BATCH) {
    await db.putMessages(prepared.slice(i, i + BATCH));
  }

  let after = await db.countMessagesByConv(conversation.id);
  if (limit > 0 && after > limit) {
    const all = await db.getMessagesByConv(conversation.id);
    all.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    await db.deleteMessages(all.slice(0, all.length - limit).map((m) => m.id));
    after = limit;
  }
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
