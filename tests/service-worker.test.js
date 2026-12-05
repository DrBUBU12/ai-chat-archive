import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as db from '../src/background/db.js';

const notifications = [];
let contextMenu;
globalThis.chrome = {
  runtime: {
    onInstalled: { addListener() {} },
    onMessage: { addListener() {} },
    async sendMessage(message) { notifications.push(message); },
  },
  contextMenus: { onClicked: { addListener(listener) { contextMenu = listener; } } },
  action: { onClicked: { addListener() {} } },
};
await import('../src/background/service-worker.js');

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
