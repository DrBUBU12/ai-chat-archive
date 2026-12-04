import test from 'node:test';
import assert from 'node:assert/strict';

import {
  looksLikeMessageItem,
  findMessageArrays,
  pickBestMessageArray,
  extractFromPayload,
} from '../src/shared/payload.js';

test('looksLikeMessageItem requires both a role and a content field', () => {
  assert.equal(looksLikeMessageItem({ role: 'user', content: 'hi' }), true);
  assert.equal(looksLikeMessageItem({ sender: 'human', text: 'hi' }), true);
  assert.equal(looksLikeMessageItem({ role: 'user' }), false);
  assert.equal(looksLikeMessageItem({ content: 'hi' }), false);
  assert.equal(looksLikeMessageItem('string'), false);
  assert.equal(looksLikeMessageItem(null), false);
});

test('findMessageArrays ignores arrays that are not message lists', () => {
  const payload = {
    tags: ['a', 'b', 'c'],
    stats: [{ role: 1 }, { role: 2 }],
  };
  assert.equal(findMessageArrays(payload).length, 0);
});

test('findMessageArrays finds a deeply nested message list', () => {
  const payload = {
    data: {
      biz_data: {
        chat_messages: [
          { role: 'USER', content: 'a' },
          { role: 'ASSISTANT', content: 'b' },
        ],
      },
    },
  };
  const arrays = findMessageArrays(payload);
  assert.equal(arrays.length, 1);
  assert.equal(arrays[0].length, 2);
});

test('findMessageArrays tolerates one non-message item in the array', () => {
  const payload = {
    messages: [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
      { role: 'assistant', content: 'c' },
      { meta: true },
    ],
  };
  assert.equal(findMessageArrays(payload).length, 1);
});

test('pickBestMessageArray chooses the longest list', () => {
  const best = pickBestMessageArray([
    [{ role: 'user', content: 'a' }],
    [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
    ],
  ]);
  assert.equal(best.length, 2);
});

test('extractFromPayload pulls messages, title and conversation id', () => {
  const payload = {
    code: 0,
    data: {
      biz_data: {
        chat_session: { id: 'sess-9', title: '关于向量数据库' },
        chat_messages: [
          { role: 'USER', content: '向量数据库怎么选' },
          { role: 'ASSISTANT', content: '{ "content": "看场景" }' },
        ],
      },
    },
  };
  const extracted = extractFromPayload(payload);
  assert.equal(extracted.messages.length, 2);
  assert.equal(extracted.title, '关于向量数据库');
  assert.equal(extracted.platformConvId, 'sess-9');
});

test('extractFromPayload returns nulls for non-chat payloads', () => {
  const extracted = extractFromPayload({ ok: true, items: [{ id: 1 }] });
  assert.equal(extracted.messages, null);
});

test('findMessageArrays does not recurse forever on cyclic objects', () => {
  const payload = { messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] };
  payload.self = payload.some ?? payload;
  payload.messages[0].parent = payload.messages;
  const arrays = findMessageArrays(payload);
  assert.ok(arrays.length >= 1);
});
