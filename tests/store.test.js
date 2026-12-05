import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/background/db.js';
import { ingestCapture, getConversationWithMessages, updateSettings } from '../src/background/store.js';
import { search } from '../src/background/search-service.js';

beforeEach(async () => { await db.wipeAll(); });
const capture = (messages, source = 'dom') => ({
  platform: 'deepseek', url: 'https://chat.deepseek.com/a/chat/s/test', messages, source,
});
const turns = [
  { id: 'dom:0', role: 'user', content: '请介绍深海蓝鲸' },
  { id: 'dom:1', role: 'assistant', content: '深海蓝鲸是一种海洋哺乳动物。' },
];

test('streaming updates replace the same turn and remove stale search tokens', async () => {
  await ingestCapture(capture([turns[0], { ...turns[1], content: '未完成片段' }]));
  const result = await ingestCapture(capture(turns));
  const entry = await getConversationWithMessages(result.conversationId);
  assert.equal(entry.messages.length, 2);
  assert.equal(entry.messages[1].content, turns[1].content);
  assert.equal((await search('未完成片段')).total, 0);
  assert.equal((await search('深海蓝鲸')).total, 1);
});

test('network and DOM captures of the same turns do not create duplicates', async () => {
  await ingestCapture(capture(turns));
  const network = turns.map((m, i) => ({ ...m, id: `network:${i}` }));
  const result = await ingestCapture(capture(network, 'network'));
  assert.equal(result.total, 2);
  assert.equal(result.inserted, 0);
});

test('repeated text in distinct turns is retained and recapture is idempotent', async () => {
  const repeated = [...turns, ...turns.map((m, i) => ({ ...m, id: `dom:${i + 2}` }))];
  await ingestCapture(capture(repeated));
  const result = await ingestCapture(capture(repeated));
  assert.equal(result.total, 4);
  assert.equal(result.inserted, 0);
});

test('DOM ids keep updating a turn first captured with provider ids', async () => {
  await ingestCapture(capture(turns.map((m, i) => ({ ...m, id: `net:${i}` })), 'network'));
  await ingestCapture(capture(turns));
  const result = await ingestCapture(capture([turns[0], { ...turns[1], content: '蓝鲸回答已经更新' }]));
  const entry = await getConversationWithMessages(result.conversationId);
  assert.equal(entry.messages.length, 2);
  assert.equal(entry.messages[1].content, '蓝鲸回答已经更新');
});

test('simultaneous captures retain both updates without duplicating a conversation', async () => {
  await Promise.all([ingestCapture(capture(turns)), ingestCapture(capture(turns))]);
  assert.equal(await db.countConversations(), 1);
  assert.equal(await db.countMessages(), 2);
});

test('message cap applies to all stored turns after later captures', async () => {
  await ingestCapture(capture(turns));
  await updateSettings({ maxMessagesPerConversation: 2 });
  const next = [...turns, { id: 'dom:2', role: 'user', content: '接着提问' }, { id: 'dom:3', role: 'assistant', content: '第二轮回答' }];
  const result = await ingestCapture(capture(next));
  const entry = await getConversationWithMessages(result.conversationId);
  assert.equal(entry.messages.length, 2);
  assert.equal(entry.messages[0].content, '接着提问');
});

test('deleting a conversation also removes its messages from search', async () => {
  const result = await ingestCapture(capture(turns));
  await db.deleteConversation(result.conversationId);
  assert.equal(await db.countMessages(), 0);
  assert.equal((await search('深海蓝鲸')).total, 0);
});

test('wipe clears conversations, messages and settings in an isolated database', async () => {
  await ingestCapture(capture(turns));
  await updateSettings({ autoCapture: false });
  await db.wipeAll();
  assert.equal(await db.countConversations(), 0);
  assert.equal(await db.countMessages(), 0);
  assert.equal(await db.getMeta('settings', null), null);
});
