/**
 * Query execution: IndexedDB token index -> candidate messages -> ranked
 * conversation hits.
 *
 * Two-stage retrieval:
 *   1. token index (fast, precise)
 *   2. substring scan fallback (slow, but catches single-character queries and
 *      anything the CJK segmentation missed)
 */

import {
  prepareQuery,
  scoreCandidates,
  needsSubstringFallback,
  substringFilter,
} from '../shared/search.js';
import * as db from './db.js';

const MAX_QUERY_TOKENS = 8;
const MAX_CANDIDATES = 4000;
const MAX_SNIPPETS_PER_CONVERSATION = 3;

export function makeSnippet(content, normalizedQuery, radius = 70) {
  const text = String(content || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (!normalizedQuery) return text.slice(0, radius * 2);

  const index = text.toLowerCase().indexOf(normalizedQuery);
  if (index === -1) return text.slice(0, radius * 2);

  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + normalizedQuery.length + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function groupByConversation(ranked) {
  const buckets = new Map();
  for (const message of ranked) {
    let bucket = buckets.get(message.convId);
    if (!bucket) {
      bucket = {
        convId: message.convId,
        platform: message.platform,
        score: message.score,
        messages: [],
      };
      buckets.set(message.convId, bucket);
    }
    if (message.score > bucket.score) bucket.score = message.score;
    if (bucket.messages.length < MAX_SNIPPETS_PER_CONVERSATION) {
      bucket.messages.push(message);
    }
  }
  return [...buckets.values()];
}

/**
 * @param {string} rawQuery
 * @param {{limit?: number, platform?: string|null, substring?: boolean}} [options]
 */
export async function search(rawQuery, options = {}) {
  const query = prepareQuery(rawQuery);
  const limit = options.limit ?? 50;

  if (!query.normalized) {
    return { query: '', total: 0, hits: [] };
  }

  const tokens = query.tokens.slice(0, MAX_QUERY_TOKENS);
  const totalDocs = Math.max(1, await db.countMessages());
  const docFreq = new Map();

  let ranked = [];

  if (tokens.length > 0) {
    const postingLists = await Promise.all(tokens.map((token) => db.postingIds(token)));
    tokens.forEach((token, i) => docFreq.set(token, postingLists[i].length));

    const idSet = new Set();
    for (const list of postingLists) {
      for (const id of list) {
        if (idSet.size >= MAX_CANDIDATES) break;
        idSet.add(id);
      }
    }

    const messages = await db.getMessagesByIds([...idSet]);
    ranked = scoreCandidates(messages, query, { docFreq, totalDocs });
  }

  // A full scan is expensive, so only pay for it when the index clearly fell
  // short or the query is too short for the token index to help.
  const wantFallback =
    needsSubstringFallback(query) ||
    (ranked.length < 3 && query.normalized.length <= 8) ||
    options.substring === true;

  if (wantFallback) {
    const all = await db.getAllMessages({ limit: 200_000 });
    const filtered = substringFilter(all, query).slice(0, MAX_CANDIDATES);
    const known = new Set(ranked.map((m) => m.id));
    const extra = filtered.filter((m) => !known.has(m.id));
    if (extra.length > 0) {
      const extraRanked = scoreCandidates(extra, query, {
        docFreq,
        totalDocs: Math.max(totalDocs, all.length),
      });
      ranked = ranked.concat(extraRanked).sort((a, b) => b.score - a.score);
    }
  }

  const buckets = groupByConversation(ranked);

  // Title matches: a conversation can be relevant even when the body never
  // repeats the query verbatim.
  const allConversations = await db.getAllConversations();
  const seenConv = new Map(buckets.map((b) => [b.convId, b]));
  for (const conversation of allConversations) {
    const title = (conversation.title || '').toLowerCase();
    if (!title || !title.includes(query.normalized)) continue;
    if (seenConv.has(conversation.id)) continue;
    const bucket = {
      convId: conversation.id,
      platform: conversation.platform,
      score: 1.2,
      messages: [],
      titleHit: true,
    };
    seenConv.set(conversation.id, bucket);
    buckets.push(bucket);
  }

  const conversationMap = new Map(allConversations.map((c) => [c.id, c]));

  let hits = buckets
    .map((bucket) => {
      const conversation = conversationMap.get(bucket.convId);
      if (!conversation) return null;
      if (options.platform && conversation.platform !== options.platform) return null;
      return {
        conversation,
        score: bucket.score,
        titleHit: Boolean(bucket.titleHit),
        matches: bucket.messages.map((message) => ({
          id: message.id,
          role: message.role,
          timestamp: message.timestamp,
          snippet: makeSnippet(message.content, query.normalized),
        })),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  const total = hits.length;
  hits = hits.slice(0, limit);

  return { query: query.raw, total, hits };
}
