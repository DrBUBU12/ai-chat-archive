/**
 * Text normalisation + tokenisation for the local full-text index.
 *
 * Design notes
 * ------------
 * The corpus is mostly Chinese with embedded English/code. Chinese has no
 * spaces, so we combine two signals:
 *
 *   1. Intl.Segmenter words  -> high precision ("人工智能" stays one token)
 *   2. contiguous CJK bigrams -> high recall  ("工智" catches re-segmentation)
 *
 * Single CJK characters are deliberately NOT indexed: they are almost all
 * stopwords ("的", "了", "是") and would create enormous posting lists. A
 * query consisting only of single characters is handled by the substring
 * fallback in search.js instead.
 */

const CJK_RANGES =
  '\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af';

const CJK_ONLY = new RegExp(`^[${CJK_RANGES}]+$`);
const CJK_RUN = new RegExp(`[${CJK_RANGES}]+`, 'g');
const CJK_CHAR = new RegExp(`[${CJK_RANGES}]`);

// latin words, keeping common code-ish joiners so "useEffect", "a.b",
// "gpt-4o" and "foo@bar" stay as single tokens.
const LATIN_WORD = /[a-z0-9]+(?:[._@+\-][a-z0-9]+)*/g;

export const MAX_TOKENS_PER_MESSAGE = 512;
export const MAX_TOKENS_PER_QUERY = 32;

let cachedSegmenter;

/** Test hook: pass null to simulate an engine without Intl.Segmenter. */
export function __setSegmenterForTests(segmenter) {
  cachedSegmenter = segmenter;
}

function getSegmenter() {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  try {
    cachedSegmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter('zh-Hans', { granularity: 'word' })
        : null;
  } catch {
    cachedSegmenter = null;
  }
  return cachedSegmenter;
}

/**
 * NFKC folds full-width forms to half-width, lower-cases, and strips
 * zero-width / bidi control characters that copy-paste out of web pages.
 */
export function normalizeText(input) {
  if (input == null) return '';
  let s = String(input);
  if (!s) return '';
  s = s.normalize('NFKC');
  s = s.replace(/[​-‏‪-‮﻿]/g, '');
  return s.toLowerCase();
}

export function containsCJK(text) {
  return CJK_CHAR.test(String(text ?? ''));
}

/**
 * @param {string} text
 * @param {{maxTokens?: number}} [options]
 * @returns {string[]} de-duplicated tokens, in first-seen order
 */
export function tokenize(text, options = {}) {
  const max = options.maxTokens ?? MAX_TOKENS_PER_MESSAGE;
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const seen = new Set();
  const tokens = [];
  const push = (token) => {
    if (!token || token.length > 64 || seen.has(token)) return;
    seen.add(token);
    tokens.push(token);
  };

  for (const match of normalized.matchAll(LATIN_WORD)) push(match[0]);

  const segmenter = getSegmenter();
  if (segmenter) {
    for (const part of segmenter.segment(normalized)) {
      if (!part.isWordLike) continue;
      const word = part.segment;
      // Only multi-character CJK words become tokens; single characters are
      // left to the bigram pass / substring fallback.
      if (word.length >= 2 && CJK_ONLY.test(word)) push(word);
    }
  }

  for (const match of normalized.matchAll(CJK_RUN)) {
    const run = match[0];
    if (run.length < 2) continue;
    for (let i = 0; i + 1 < run.length; i += 1) push(run.slice(i, i + 2));
  }

  return tokens.length > max ? tokens.slice(0, max) : tokens;
}

/** Tokens used to build an index entry for a stored message. */
export function tokenizeDocument(text) {
  return tokenize(text, { maxTokens: MAX_TOKENS_PER_MESSAGE });
}

/** Tokens used for a user query — same algorithm, smaller cap. */
export function tokenizeQuery(text) {
  return tokenize(text, { maxTokens: MAX_TOKENS_PER_QUERY });
}
