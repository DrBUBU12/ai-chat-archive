import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/background/db.js';

const notifications = [];
const createdMenus = [];
let contextMenu;
let messageListener;
globalThis.chrome = {
  runtime: {
    onInstalled: { addListener() {} },
    onMessage: {
      addListener(listener) {
        messageListener = listener;
      },
    },
    async sendMessage(message) {
      notifications.push(message);
    },
  },
  contextMenus: {
    onClicked: {
      addListener(listener) {
        contextMenu = listener;
      },
    },
    removeAll(callback) {
      callback();
    },
    create(item) {
      createdMenus.push(item);
    },
  },
  tabs: {
    async query() {
      return [];
    },
    async sendMessage() {},
  },
  action: { onClicked: { addListener() {} } },
};
await import('../src/background/service-worker.js');

function send(message) {
  return new Promise((resolve) => {
    messageListener(message, {}, resolve);
  });
}

test('native context-menu capture stores selected text and notifies open archive views', async () => {
  await db.wipeAll();
  notifications.length = 0;
  await contextMenu({ menuItemId: 'aikb-save-selection', selectionText: '彩虹由水滴折射和反射阳光形成。' }, {
    url: 'https://www.google.com/search?q=rainbows', title: 'rainbows - Google Search',
  });
  assert.equal(await db.countConversations(), 1);
  const messages = await db.getAllMessages();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].content, '彩虹由水滴折射和反射阳光形成。');
  assert.deepEqual(notifications, [{ type: 'archive-updated' }]);
});

test('changing the UI language rebuilds the context menu and broadcasts the change', async () => {
  notifications.length = 0;
  createdMenus.length = 0;

  const toEnglish = await send({ type: 'settings:set', patch: { language: 'en' } });
  assert.equal(toEnglish.ok, true);
  assert.equal(createdMenus.at(-1).title, 'Save to AI Chat Archive');
  assert.ok(
    notifications.some((m) => m.type === 'language-changed' && m.language === 'en'),
    'expected a language-changed broadcast',
  );

  const toChinese = await send({ type: 'settings:set', patch: { language: 'zh' } });
  assert.equal(toChinese.ok, true);
  assert.equal(createdMenus.at(-1).title, '存到 AI 对话档案');
  assert.ok(
    notifications.some((m) => m.type === 'language-changed' && m.language === 'zh'),
    'expected a language-changed broadcast',
  );
});

test('context-menu excerpts are labelled with their chat provider or AI Mode thread', async () => {
  await db.wipeAll();
  for (const [platform, url] of [
    ['chatgpt', 'https://chatgpt.com/uc/guest'],
    ['gemini', 'https://gemini.google.com/app/gem'],
    ['google-ai-mode', 'https://www.google.com/search?udm=50&q=Leaves&mtid=thread'],
  ]) {
    await contextMenu({ menuItemId: 'aikb-save-selection', selectionText: `${platform} excerpt` }, { url, title: platform });
  }
  const conversations = await db.getAllConversations();
  assert.deepEqual(conversations.map(c => c.platform).sort(), ['chatgpt', 'gemini', 'google-ai-mode']);
  assert.ok(conversations.some(c => c.id === 'google-ai-mode:thread:thread'));
});

test('new chat providers respect disabled automatic archiving while manual capture remains available', async () => {
  await db.wipeAll();
  await send({ type: 'settings:set', patch: { autoCapture: false } });
  for (const platform of ['chatgpt', 'gemini']) {
    const payload = { platform, url: `https://${platform}.example/c/test`, messages: [
      { role: 'user', content: 'Question' }, { role: 'assistant', content: 'Answer' },
    ] };
    const auto = await send({ type: 'capture-dom-auto', payload });
    assert.equal(auto.reason, 'auto-capture-disabled');
    assert.equal((await send({ type: 'capture', payload })).ok, true);
  }
  assert.equal(await db.countMessages(), 4);
});
