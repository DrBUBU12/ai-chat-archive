import test from 'node:test';
import assert from 'node:assert/strict';

import {
  prepareQuery,
  scoreCandidates,
  needsSubstringFallback,
  substringFilter,
  highlight,
} from '../src/shared/search.js';
import { tokenizeDocument } from '../src/shared/tokenize.js';

function doc(id, content, extra = {}) {
  return {
    id,
    content,
    tokens: tokenizeDocument(content),
    updatedAt: extra.updatedAt ?? 1_700_000_000_000,
    title: extra.title ?? '',
    ...extra,
  };
}

test('prepareQuery normalises and tokenises', () => {
  const q = prepareQuery('  人工智慧 GPT-4  ');
  assert.equal(q.normalized, '人工智慧 gpt-4');
  assert.ok(q.tokens.includes('gpt-4'));
  assert.ok(q.tokens.includes('人工'));
});

test('returns nothing for an empty query', () => {
  const results = scoreCandidates([doc('a', '人工智能')], prepareQuery('   '));
  assert.equal(results.length, 0);
});

test('ranks documents matching more query tokens higher', () => {
  const query = prepareQuery('向量数据库检索');
  const docs = [
    doc('a', '今天中午吃什么'),
    doc('b', '向量数据库的检索原理介绍'),
    doc('c', '向量数据库'),
  ];
  const ranked = scoreCandidates(docs, query);
  assert.equal(ranked[0].id, 'b');
  assert.ok(ranked.findIndex((d) => d.id === 'a') === -1);
});

test('exact substring match outranks partial token overlap', () => {
  const query = prepareQuery('Chrome 扩展开发');
  const docs = [
    doc('partial', '扩展包的开发流程'),
    doc('exact', 'Chrome 扩展开发入门指南'),
  ];
  const ranked = scoreCandidates(docs, query);
  assert.equal(ranked[0].id, 'exact');
  assert.equal(ranked[0].exactSubstring, true);
});

test('title hits are an additive boost, not a replacement', () => {
  const query = prepareQuery('Kimi');
  const docs = [
    doc('body', '我们聊了 kimi 的上下文长度'),
    doc('both', '我们聊了 kimi 的上下文长度', { title: 'Kimi 使用笔记' }),
  ];
  const ranked = scoreCandidates(docs, query);
  assert.equal(ranked[0].id, 'both');
});

test('a title-only match is still returned', () => {
  const query = prepareQuery('Kimi');
  const docs = [doc('titled', '一些无关的正文', { title: 'Kimi 使用笔记' })];
  const ranked = scoreCandidates(docs, query);
  assert.deepEqual(ranked.map((d) => d.id), ['titled']);
});

test('rare tokens carry more weight than common ones', () => {
  const query = prepareQuery('转录组 单细胞');
  const docFreq = new Map([
    ['转录组', 1000],
    ['单细胞', 2],
  ]);
  const docs = [
    doc('common', '转录组数据分析'),
    doc('rare', '单细胞测序数据分析'),
  ];
  const ranked = scoreCandidates(docs, query, { docFreq, totalDocs: 1000 });
  assert.equal(ranked[0].id, 'rare');
});

test('recency breaks ties without overriding relevance', () => {
  const query = prepareQuery('机器学习');
  const now = 1_800_000_000_000;
  const docs = [
    doc('old', '机器学习入门', { updatedAt: now - 1000 * 60 * 60 * 24 * 300 }),
    doc('new', '机器学习入门', { updatedAt: now }),
  ];
  const ranked = scoreCandidates(docs, query, { now });
  assert.equal(ranked[0].id, 'new');

  const strongOld = doc('strong', '机器学习 深度学习 神经网络 训练 调参', {
    updatedAt: now - 1000 * 60 * 60 * 24 * 300,
  });
  const weakNew = doc('weak', '机器学习随便聊聊', { updatedAt: now });
  const ranked2 = scoreCandidates([weakNew, strongOld], prepareQuery('机器学习 深度学习'), { now });
  assert.equal(ranked2[0].id, 'strong');
});

test('needsSubstringFallback flags single-chinese-character queries', () => {
  assert.equal(needsSubstringFallback(prepareQuery('猫')), true);
  assert.equal(needsSubstringFallback(prepareQuery('机器学习')), false);
  assert.equal(needsSubstringFallback(prepareQuery('')), false);
});

test('substringFilter finds single-character matches the index cannot', () => {
  const query = prepareQuery('猫');
  const docs = [doc('a', '我家的猫很可爱'), doc('b', '狗的日常')];
  const hits = substringFilter(docs, query);
  assert.deepEqual(hits.map((d) => d.id), ['a']);
});

test('highlight marks every occurrence', () => {
  const chunks = highlight('Kimi 很好用，我也爱 Kimi', 'kimi');
  assert.equal(chunks.filter((c) => c.hit).length, 2);
  assert.equal(chunks.map((c) => c.text).join(''), 'Kimi 很好用，我也爱 Kimi');
});

test('highlight with an empty needle returns one unhit chunk', () => {
  const chunks = highlight('内容', '');
  assert.deepEqual(chunks, [{ text: '内容', hit: false }]);
});
