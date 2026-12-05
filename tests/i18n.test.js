import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MESSAGES,
  t,
  tCount,
  setLanguage,
  normalizeLanguage,
  htmlLang,
  platformLabel,
  titleOrFallback,
} from '../src/shared/i18n.js';
import { conversationToMarkdown } from '../src/shared/format.js';

test('zh and en dictionaries define exactly the same keys', () => {
  const zh = Object.keys(MESSAGES.zh).sort();
  const en = Object.keys(MESSAGES.en).sort();
  assert.deepEqual(en, zh);
});

test('t interpolates values and falls back to the key', () => {
  assert.equal(
    t('side.saved', { inserted: 2, total: 5 }, 'zh'),
    '已保存：新增 2 条，共 5 条',
  );
  assert.equal(t('side.saved', { inserted: 2, total: 5 }, 'en'), 'Saved: 2 new, 5 total');
  assert.equal(t('missing.key', null, 'en'), 'missing.key');
});

test('tCount picks singular / plural forms', () => {
  assert.equal(tCount('common.conversations', 1, {}, 'en'), '1 conversation');
  assert.equal(tCount('common.conversations', 3, {}, 'en'), '3 conversations');
  assert.equal(tCount('common.messages', 1, {}, 'en'), '1 message');
  assert.equal(tCount('common.messages', 8, {}, 'zh'), '8 条消息');
  assert.equal(tCount('search.hits', 2, {}, 'en'), '2 conversations matched');
});

test('setLanguage switches the module language and html lang', () => {
  assert.equal(normalizeLanguage('fr'), 'zh');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(htmlLang('en'), 'en');
  assert.equal(htmlLang('zh'), 'zh-CN');

  setLanguage('en');
  assert.equal(t('common.all'), 'All');
  setLanguage('zh');
  assert.equal(t('common.all'), '全部');
});

test('titleOrFallback localizes stored placeholder titles', () => {
  assert.equal(titleOrFallback('未命名对话', 'en'), 'Untitled conversation');
  assert.equal(titleOrFallback('Untitled conversation', 'zh'), '未命名对话');
  assert.equal(titleOrFallback('   ', 'en'), 'Untitled conversation');
  assert.equal(titleOrFallback('Hello', 'zh'), 'Hello');
});

test('platformLabel translates only branded platform names', () => {
  assert.equal(platformLabel('qwen', 'zh'), '通义千问');
  assert.equal(platformLabel('qwen', 'en'), 'Qwen');
  assert.equal(platformLabel('doubao', 'en'), 'Doubao');
  assert.equal(platformLabel('imported', 'en'), 'Imported');
  assert.equal(platformLabel('deepseek', 'en'), 'DeepSeek');
});

test('Markdown export follows the requested language', () => {
  const conversation = {
    title: 'Test chat',
    platform: 'qwen',
    url: 'https://example.com/chat/1',
    createdAt: 0,
    updatedAt: 0,
  };
  const messages = [
    { role: 'user', content: 'hello' },
    { role: 'assistant', content: 'hi' },
  ];

  const en = conversationToMarkdown(conversation, messages, 'en');
  assert.match(en, /^# Test chat/m);
  assert.match(en, /- Platform: Qwen/);
  assert.match(en, /- Source: https:\/\/example.com\/chat\/1/);
  assert.match(en, /- Messages: 2/);
  assert.match(en, /## You/);
  assert.match(en, /## AI/);

  const zh = conversationToMarkdown(conversation, messages, 'zh');
  assert.match(zh, /- 平台：通义千问/);
  assert.match(zh, /- 消息数：2/);
  assert.match(zh, /## 我/);
});

test('every data-i18n key used in the HTML exists in both dictionaries', () => {
  const files = ['src/sidepanel/sidepanel.html', 'src/dashboard/dashboard.html'];
  const pattern = /data-i18n(?:-html|-placeholder|-title|-aria-label)?="([^"]+)"/g;
  const keys = new Set();
  for (const file of files) {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const match of html.matchAll(pattern)) keys.add(match[1]);
  }

  assert.ok(keys.size > 0);
  for (const key of keys) {
    assert.ok(key in MESSAGES.zh, `missing zh translation: ${key}`);
    assert.ok(key in MESSAGES.en, `missing en translation: ${key}`);
  }
});
