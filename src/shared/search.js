/**
 * Candidate ranking for the local full-text index.
 *
 * The IndexedDB layer (background/db.js) is responsible for *fetching*
 * candidates via the multiEntry token index; this module is responsible for
 * turning a candidate list into a ranked list. Keeping the scoring pure makes
 * it directly testable under `node --test`.
 */

import { normalizeText, tokenizeQuery } from './tokenize.js';

/**
 * @param {string} rawQuery
 * @returns {{raw: string, normalized: string, tokens: string[]}}
 */
export function prepareQuery(rawQuery) {
  const raw = String(rawQuery ?? '').trim();
  return { raw, normalized: normalizeText(raw), tokens: tokenizeQuery(raw) };
}

/**
 * A query that produced no usable tokens (e.g. a single Chinese character,
 * or punctuation) still deserves a substring scan.
 */
export function needsSubstringFallback(query) {
  if (!query.normalized) return false;
  if (query.tokens.length === 0) return true;
  // Very short queries are dominated by the substring match anyway.
  return query.normalized.length <= 2;
}

function docTokenSet(doc) {
  if (doc.tokens instanceof Set) return doc.tokens;
  return new Set(doc.tokens || []);
}

/**
 * @param {Array<{id: string, tokens?: Iterable<string>, title?: string,
 *   content?: string, searchText?: string, updatedAt?: number}>} candidates
 * @param {{raw: string, normalized: string, tokens: string[]}} query
 * @param {{now?: number, docFreq?: Map<string, number>, totalDocs?: number}} [options]
 */
export function scoreCandidates(candidates, query, options = {}) {
  const {
    now = Date.now(),
    docFreq = new Map(),
    totalDocs = Math.max(1, candidates.length),
  } = options;

  const querySet = new Set(query.tokens);
  const results = [];

  for (const doc of candidates) {
    const tokens = docTokenSet(doc);
    let matched = 0;
    let idf = 0;

    for (const token of querySet) {
      if (!tokens.has(token)) continue;
      matched += 1;
      const df = docFreq.get(token) || 1;
      // Tokens that appear in almost every document contribute little.
      idf += Math.log(1 + totalDocs / df);
    }

    const haystack = (doc.searchText || doc.content || '').toLowerCase();
    const title = (doc.title || '').toLowerCase();
    const exactSubstring =
      query.normalized.length >= 2 && haystack.includes(query.normalized);
    const titleHit = query.normalized.length >= 1 && title.includes(query.normalized);

    if (matched === 0 && !exactSubstring && !titleHit) continue;

    const coverage = querySet.size ? matched / querySet.size : 0;
    const ageDays = doc.updatedAt
      ? Math.max(0, (now - doc.updatedAt) / 86_400_000)
      : 365;
    // Mild recency preference; never enough to outrank a much better match.
    const recency = 1 + 0.15 * Math.exp(-ageDays / 30);

    const score =
      (coverage * 4 +
        Math.min(idf, 6) * 0.5 +
        (exactSubstring ? 3 : 0) +
        (titleHit ? 4.5 : 0)) *
      recency;

    results.push({
      ...doc,
      score,
      matchedTokens: matched,
      coverage,
      exactSubstring,
    });
  }

  results.sort(
    (a, b) => b.score - a.score || (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  return results;
}

/**
 * Cheap substring scan used when the token index gives too little.
 * @param {Array<{content?: string, title?: string, searchText?: string}>} docs
 */
export function substringFilter(docs, query) {
  const needle = query.normalized;
  if (!needle) return [];
  return docs.filter((doc) => {
    const haystack = (doc.searchText || doc.content || '').toLowerCase();
    return haystack.includes(needle) || (doc.title || '').toLowerCase().includes(needle);
  });
}

/**
 * Highlight helper used by both UI surfaces. Returns an array of
 * `{text, hit}` chunks covering the whole input.
 */
export function highlight(text, rawQuery, maxChunks = 400) {
  const needle = normalizeText(rawQuery);
  if (!needle || !text) return [{ text: String(text ?? ''), hit: false }];

  const lower = String(text).toLowerCase();
  const chunks = [];
  let cursor = 0;
  let index = lower.indexOf(needle, 0);
  let guard = 0;

  while (index !== -1 && guard < maxChunks) {
    if (index > cursor) chunks.push({ text: text.slice(cursor, index), hit: false });
    chunks.push({ text: text.slice(index, index + needle.length), hit: true });
    cursor = index + needle.length;
    index = lower.indexOf(needle, cursor);
    guard += 1;
  }
  if (cursor < text.length) chunks.push({ text: text.slice(cursor), hit: false });
  return chunks;
}
