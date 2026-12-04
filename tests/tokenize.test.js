import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeText,
  tokenize,
  tokenizeQuery,
  containsCJK,
  MAX_TOKENS_PER_MESSAGE,
} from '../src/shared/tokenize.js';

test('normalizeText folds full-width forms and lower-cases latin', () => {
  assert.equal(normalizeText('ＡＢＣ　１２３'), 'abc 123');
  assert.equal(normalizeText('Hello World'), 'hello world');
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  assert.equal(normalizeText(123), '123');
});

test('normalizeText strips zero-width characters', () => {
  assert.equal(normalizeText('人​工‌智能'), '人工智能');
});

test('tokenize emits CJK bigrams for a contiguous run', () => {
  const tokens = tokenize('人工智能');
  for (const expected of ['人工', '工智', '智能']) {
    assert.ok(tokens.includes(expected), `missing bigram ${expected}`);
  }
});

test('tokenize keeps latin/code tokens whole', () => {
  const tokens = tokenize('使用 useEffect 和 gpt-4o 调 anthropic.news');
  assert.ok(tokens.includes('useeffect'));
  assert.ok(tokens.includes('gpt-4o'));
  assert.ok(tokens.includes('anthropic.news'));
});

test('tokenize de-duplicates', () => {
  const tokens = tokenize('你好 你好 你好');
  assert.equal(new Set(tokens).size, tokens.length);
});

test('tokenize ignores single CJK characters as standalone words', () => {
  const tokens = tokenize('猫');
  assert.deepEqual(tokens, []);
});

test('tokenize caps token count', () => {
  const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
  const tokens = tokenize(long, { maxTokens: 100 });
  assert.equal(tokens.length, 100);
  assert.ok(MAX_TOKENS_PER_MESSAGE >= 100);
});

test('tokenizeQuery handles empty and whitespace input', () => {
  assert.deepEqual(tokenizeQuery(''), []);
  assert.deepEqual(tokenizeQuery('    '), []);
  assert.deepEqual(tokenizeQuery(null), []);
});

test('tokenizeQuery is stable across full-width input', () => {
  const a = tokenizeQuery('ＡＢＣ');
  const b = tokenizeQuery('abc');
  assert.deepEqual(a, b);
});

test('containsCJK detects chinese but not latin', () => {
  assert.equal(containsCJK('你好'), true);
  assert.equal(containsCJK('hello'), false);
  assert.equal(containsCJK('hello 世界'), true);
});

test('tokenize works when Intl.Segmenter is unavailable', async () => {
  const mod = await import('../src/shared/tokenize.js');
  mod.__setSegmenterForTests(null);
  try {
    const tokens = mod.tokenize('人工智能');
    assert.ok(tokens.includes('人工'));
    assert.ok(tokens.includes('工智'));
    assert.ok(tokens.includes('智能'));
  } finally {
    mod.__setSegmenterForTests(undefined);
  }
});
