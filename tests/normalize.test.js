import test from 'node:test';
import assert from 'node:assert/strict';

import {
  coerceRole,
  extractContent,
  normalizeMessages,
  normalizeCapture,
} from '../src/shared/normalize.js';

test('coerceRole understands the role aliases seen in the wild', () => {
  assert.equal(coerceRole('USER'), 'user');
  assert.equal(coerceRole('human'), 'user');
  assert.equal(coerceRole(true), 'user');
  assert.equal(coerceRole('ASSISTANT'), 'assistant');
  assert.equal(coerceRole('bot'), 'assistant');
  assert.equal(coerceRole(false), 'assistant');
  assert.equal(coerceRole('system'), 'system');
  assert.equal(coerceRole('whatever'), 'unknown');
  assert.equal(coerceRole(undefined), 'unknown');
});

test('extractContent handles strings, blocks and nested objects', () => {
  assert.equal(extractContent('hello'), 'hello');
  assert.equal(extractContent([{ text: 'a' }, { text: 'b' }]), 'a\nb');
  assert.equal(extractContent({ content: { text: 'nested' } }), 'nested');
  assert.equal(extractContent({ parts: ['x', 'y'] }), 'x\ny');
  assert.equal(extractContent(null), '');
  assert.equal(extractContent({ thinking_content: 'should be ignored' }), '');
});

test('normalizeMessages converts unix seconds to milliseconds', () => {
  const [message] = normalizeMessages([
    { role: 'user', content: 'hi', created_at: 1_700_000_000 },
  ]);
  assert.equal(message.timestamp, 1_700_000_000_000);
});

test('normalizeMessages drops system messages by default', () => {
  const messages = normalizeMessages([
    { role: 'system', content: 'you are a helpful assistant' },
    { role: 'user', content: 'hi' },
  ]);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].role, 'user');
});

test('normalizeMessages keeps system messages when asked', () => {
  const messages = normalizeMessages(
    [
      { role: 'system', content: 'prompt' },
      { role: 'user', content: 'hi' },
    ],
    { keepSystem: true },
  );
  assert.equal(messages.length, 2);
});

test('normalizeMessages infers roles by alternation when absent', () => {
  const messages = normalizeMessages(['first', 'second']);
  assert.deepEqual(
    messages.map((m) => m.role),
    ['user', 'assistant'],
  );
});

test('normalizeCapture derives a title from the first user message', () => {
  const result = normalizeCapture({
    platform: 'deepseek',
    url: 'https://chat.deepseek.com/a/chat/s/abc',
    messages: [
      { role: 'user', content: '帮我理解一下 transformer 的注意力机制' },
      { role: 'assistant', content: '好的' },
    ],
  });
  assert.ok(result.conversation.title.startsWith('帮我理解一下 transformer'));
});

test('normalizeCapture prefers the conversation path over a supplied id', () => {
  // Every capture of the same conversation must land on the same record, so
  // the URL path wins even if an adapter hands us an id.
  const result = normalizeCapture({
    platform: 'kimi',
    platformConvId: 'conv-123',
    url: 'https://www.kimi.com/chat/xyz',
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.equal(result.conversation.id, 'kimi:/chat/xyz');
});

test('normalizeCapture falls back to a supplied id when the URL has no path', () => {
  const result = normalizeCapture({
    platform: 'imported',
    platformConvId: 'chatgpt-abc',
    url: null,
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.equal(result.conversation.id, 'imported:chatgpt-abc');
});

test('normalizeCapture is stable across query-string changes', () => {
  const base = {
    platform: 'deepseek',
    messages: [{ role: 'user', content: 'same conversation' }],
  };
  const a = normalizeCapture({ ...base, url: 'https://chat.deepseek.com/a/chat/s/abc?x=1' });
  const b = normalizeCapture({ ...base, url: 'https://chat.deepseek.com/a/chat/s/abc?x=2' });
  assert.equal(a.conversation.id, b.conversation.id);
});

test('normalizeCapture gives different conversations different ids', () => {
  const base = {
    platform: 'deepseek',
    messages: [{ role: 'user', content: 'same content' }],
  };
  const a = normalizeCapture({ ...base, url: 'https://chat.deepseek.com/a/chat/s/aaa' });
  const b = normalizeCapture({ ...base, url: 'https://chat.deepseek.com/a/chat/s/bbb' });
  assert.notEqual(a.conversation.id, b.conversation.id);
});

test('normalizeCapture is idempotent for identical captures', () => {
  const payload = {
    platform: 'qwen',
    url: 'https://chat.qwen.ai/c/abc',
    messages: [
      { role: 'user', content: '问题' },
      { role: 'assistant', content: '回答' },
    ],
  };
  const a = normalizeCapture(payload);
  const b = normalizeCapture(payload);
  assert.deepEqual(
    a.messages.map((m) => m.id),
    b.messages.map((m) => m.id),
  );
});

test('normalizeCapture keys a conversation by its URL path', () => {
  const base = { platform: 'kimi', messages: [{ role: 'user', content: 'hi' }] };
  const a = normalizeCapture({ ...base, url: 'https://www.kimi.com/chat/abc123' });
  const b = normalizeCapture({ ...base, url: 'https://www.kimi.com/chat/abc123?ref=x' });
  assert.equal(a.conversation.id, 'kimi:/chat/abc123');
  assert.equal(a.conversation.id, b.conversation.id);
});

test('normalizeCapture does not merge every new chat on a bare URL', () => {
  const a = normalizeCapture({
    platform: 'deepseek',
    url: 'https://chat.deepseek.com/',
    messages: [{ role: 'user', content: '第一个问题' }],
  });
  const b = normalizeCapture({
    platform: 'deepseek',
    url: 'https://chat.deepseek.com/',
    messages: [{ role: 'user', content: '完全不同的问题' }],
  });
  assert.notEqual(a.conversation.id, b.conversation.id);
});

test('normalizeCapture buckets google-ai captures by query', () => {
  const a = normalizeCapture({
    platform: 'google-ai',
    title: '如何学习 Rust',
    url: 'https://www.google.com/search?q=rust',
    messages: [{ role: 'assistant', content: '回答 A' }],
  });
  const b = normalizeCapture({
    platform: 'google-ai',
    title: '如何学习 Rust',
    url: 'https://www.google.com/search?q=rust&udm=50',
    messages: [{ role: 'assistant', content: '回答 B' }],
  });
  const c = normalizeCapture({
    platform: 'google-ai',
    title: '另一种问题',
    url: 'https://www.google.com/search?q=other',
    messages: [{ role: 'assistant', content: '回答 C' }],
  });
  assert.equal(a.conversation.id, b.conversation.id);
  assert.notEqual(a.conversation.id, c.conversation.id);
});

test('normalizeCapture returns null when there is nothing to store', () => {
  assert.equal(normalizeCapture({ platform: 'kimi', messages: [] }), null);
  assert.equal(normalizeCapture({ platform: 'kimi', messages: [{ role: 'user', content: '   ' }] }), null);
  assert.equal(normalizeCapture(null), null);
});

test('AI Mode keeps follow-ups in the same thread while separating threads and Overview', () => {
  const base = { platform: 'google-ai-mode', title: 'Leaves', messages: [{ id: 'q1', role: 'user', content: 'Leaves' }, { id: 'a1', role: 'assistant', content: 'Green' }] };
  const a = normalizeCapture({ ...base, url: 'https://www.google.com/search?udm=50&q=Leaves&mtid=thread1&mstk=old' });
  const b = normalizeCapture({ ...base, title: 'Follow-up', url: 'https://www.google.com/search?udm=50&q=Follow-up&mtid=thread1&mstk=new' });
  const c = normalizeCapture({ ...base, url: 'https://www.google.com/search?udm=50&q=Leaves&mtid=thread2' });
  const overview = normalizeCapture({ ...base, platform: 'google-ai', url: 'https://www.google.com/search?q=Leaves' });
  assert.equal(a.conversation.id, b.conversation.id);
  assert.notEqual(a.conversation.id, c.conversation.id);
  assert.notEqual(a.conversation.id, overview.conversation.id);
});

test('new providers retain conversation paths across query parameters and keep different chats separate', () => {
  for (const [platform, origin, path] of [['chatgpt', 'https://chatgpt.com', '/c/'], ['gemini', 'https://gemini.google.com', '/app/']]) {
    const base = { platform, messages: [{ role: 'user', content: 'Same question' }] };
    const a = normalizeCapture({ ...base, url: origin + path + 'one?x=1' });
    const b = normalizeCapture({ ...base, url: origin + path + 'one?x=2' });
    const c = normalizeCapture({ ...base, url: origin + path + 'two' });
    assert.equal(a.conversation.id, b.conversation.id);
    assert.notEqual(a.conversation.id, c.conversation.id);
  }
});
