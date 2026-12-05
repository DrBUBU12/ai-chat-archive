import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isBackup,
  parseChatGPTExport,
  parseImportFile,
} from '../src/background/importers.js';

test('isBackup recognises our own backup envelope', () => {
  assert.equal(isBackup({ format: 'ai-chat-archive', messages: [] }), true);
  assert.equal(isBackup({ format: 'other', messages: [] }), false);
  assert.equal(isBackup(null), false);
});

test('parseChatGPTExport linearises a mapping into messages', () => {
  const fixture = [
    {
      id: 'conv-1',
      title: '测试对话',
      mapping: {
        a: { message: { id: 'm1', author: { role: 'user' }, content: { parts: ['你好'] }, create_time: 1 } },
        b: { message: { id: 'm2', author: { role: 'assistant' }, content: { parts: ['你好，有什么可以帮'] }, create_time: 2 } },
        c: { message: null },
      },
    },
  ];
  const captures = parseChatGPTExport(fixture);
  assert.equal(captures.length, 1);
  assert.equal(captures[0].title, '测试对话');
  assert.equal(captures[0].messages.length, 2);
  assert.deepEqual(
    captures[0].messages.map((m) => m.role),
    ['user', 'assistant'],
  );
});

test('parseImportFile detects a ChatGPT export', () => {
  const text = JSON.stringify([
    { id: 'x', title: 't', mapping: { a: { message: { author: { role: 'user' }, content: { parts: ['hi'] } } } } },
  ]);
  const parsed = parseImportFile(text, 'conversations.json');
  assert.equal(parsed.mode, 'captures');
  assert.equal(parsed.captures.length, 1);
});

test('parseImportFile detects a plain message array', () => {
  const text = JSON.stringify([
    { role: 'user', content: '问题' },
    { role: 'assistant', content: '回答' },
  ]);
  const parsed = parseImportFile(text, 'chat.json');
  assert.equal(parsed.mode, 'captures');
  assert.equal(parsed.detected, '消息列表');
  assert.equal(parsed.captures.length, 1);
});

test('parseImportFile detects JSONL', () => {
  const text = [
    JSON.stringify({ role: 'user', content: '一' }),
    JSON.stringify({ role: 'assistant', content: '二' }),
  ].join('\n');
  const parsed = parseImportFile(text, 'chat.jsonl');
  assert.equal(parsed.mode, 'captures');
  assert.equal(parsed.captures[0].messages.length, 2);
});

test('parseImportFile detects a backup and passes it through', () => {
  const backup = {
    format: 'ai-chat-archive',
    version: 1,
    conversations: [{ id: 'kimi:1', title: 't', platform: 'kimi' }],
    messages: [{ id: 'kimi:1|a', convId: 'kimi:1', role: 'user', content: 'hi', tokens: ['hi'] }],
  };
  const parsed = parseImportFile(JSON.stringify(backup), 'backup.json');
  assert.equal(parsed.mode, 'backup');
  assert.equal(parsed.backup.conversations.length, 1);
});

test('parseImportFile rejects garbage with a readable message', () => {
  assert.throws(() => parseImportFile('not json at all', 'x.txt'), /无法解析/);
  assert.throws(() => parseImportFile('   ', 'x.txt'), /文件是空的/);
  assert.throws(() => parseImportFile('{"a":1}', 'x.json'), /无法识别/);
});

test('parseImportFile localizes errors and detected labels', () => {
  assert.throws(() => parseImportFile('not json at all', 'x.txt', 'en'), /Could not parse/);
  assert.throws(() => parseImportFile('   ', 'x.txt', 'en'), /file is empty/);
  assert.throws(() => parseImportFile('{"a":1}', 'x.json', 'en'), /Unrecognized file format/);

  const parsed = parseImportFile(
    JSON.stringify([{ role: 'user', content: 'question' }]),
    'chat.json',
    'en',
  );
  assert.equal(parsed.detected, 'Message list');
});
