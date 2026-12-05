/**
 * Thin promise wrapper over IndexedDB.
 *
 * Stores
 *   conversations : keyPath id, indexes byPlatform / byUpdated
 *   messages      : keyPath id, indexes byConv / byTime / byTokens(multiEntry)
 *   meta          : keyPath key  (settings, counters, import log)
 *
 * `byTokens` is the inverted index: each message stores the array of tokens
 * produced by shared/tokenize.js, and IndexedDB can answer "which messages
 * contain token X" natively.
 */

import { DB_NAME, DB_VERSION } from '../shared/constants.js';

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains('conversations')) {
        const store = db.createObjectStore('conversations', { keyPath: 'id' });
        store.createIndex('byPlatform', 'platform', { unique: false });
        store.createIndex('byUpdated', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('messages')) {
        const store = db.createObjectStore('messages', { keyPath: 'id' });
        store.createIndex('byConv', 'convId', { unique: false });
        store.createIndex('byTime', 'timestamp', { unique: false });
        store.createIndex('byTokens', 'tokens', { unique: false, multiEntry: true });
      }

      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error('IndexedDB upgrade blocked; close other extension pages and retry.'));
  });
  return dbPromise;
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    let failed = false;
    try {
      result = fn(store, tx);
    } catch (error) {
      failed = true;
      reject(error);
    }
    if (failed) return;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/* ------------------------------------------------------------------ meta */

export async function getMeta(key, fallback = null) {
  const value = await withStore('meta', 'readonly', (store) =>
    reqToPromise(store.get(key)),
  );
  return value === undefined ? fallback : value?.value;
}

export async function setMeta(key, value) {
  await withStore('meta', 'readwrite', (store) => store.put({ key, value }));
  return value;
}

export async function patchMeta(patch) {
  await withStore('meta', 'readwrite', (store) => {
    for (const [key, value] of Object.entries(patch)) store.put({ key, value });
  });
  return patch;
}

/* --------------------------------------------------------- conversations */

export async function putConversation(conversation) {
  await withStore('conversations', 'readwrite', (store) => store.put(conversation));
  return conversation;
}

export async function getConversation(id) {
  return withStore('conversations', 'readonly', (store) => reqToPromise(store.get(id)));
}

export async function getAllConversations() {
  return withStore('conversations', 'readonly', (store) =>
    reqToPromise(store.getAll()),
  );
}

export async function listConversations({ platform = null, limit = 100, offset = 0 } = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('conversations', 'readonly');
    const store = tx.objectStore('conversations');
    const index = store.index('byUpdated');
    const out = [];
    let skipped = 0;

    const request = index.openCursor(null, 'prev');
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(out);
        return;
      }
      const value = cursor.value;
      if (platform && value.platform !== platform) {
        cursor.continue();
        return;
      }
      if (skipped < offset) {
        skipped += 1;
        cursor.continue();
        return;
      }
      out.push(value);
      if (out.length >= limit) {
        resolve(out);
        return;
      }
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function countConversations() {
  return withStore('conversations', 'readonly', (store) =>
    reqToPromise(store.count()),
  );
}

export async function deleteConversation(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['conversations', 'messages'], 'readwrite');
    tx.objectStore('conversations').delete(id);

    const index = tx.objectStore('messages').index('byConv');
    const request = index.openKeyCursor(IDBKeyRange.only(id));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      tx.objectStore('messages').delete(cursor.primaryKey);
      cursor.continue();
    };

    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/* -------------------------------------------------------------- messages */

export async function putMessages(messages) {
  if (!messages || messages.length === 0) return 0;
  await withStore('messages', 'readwrite', (store) => {
    for (const message of messages) store.put(message);
  });
  return messages.length;
}

export async function getMessage(id) {
  return withStore('messages', 'readonly', (store) => reqToPromise(store.get(id)));
}

export async function getMessagesByConv(convId) {
  return withStore('messages', 'readonly', (store) =>
    reqToPromise(store.index('byConv').getAll(IDBKeyRange.only(convId))),
  );
}

export async function countMessagesByConv(convId) {
  return withStore('messages', 'readonly', (store) =>
    reqToPromise(store.index('byConv').count(IDBKeyRange.only(convId))),
  );
}

export async function deleteMessages(ids) {
  await withStore('messages', 'readwrite', (store) => {
    for (const id of ids) store.delete(id);
  });
}

export async function getMessagesByIds(ids) {
  if (!ids || ids.length === 0) return [];
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readonly');
    const store = tx.objectStore('messages');
    const out = [];
    let remaining = ids.length;
    for (const id of ids) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) out.push(request.result);
        remaining -= 1;
        if (remaining === 0) resolve(out);
      };
      request.onerror = () => reject(request.error);
    }
  });
}

export async function getAllMessages({ limit = Infinity } = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('messages', 'readonly');
    const request = tx.objectStore('messages').openCursor();
    const out = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || out.length >= limit) {
        resolve(out);
        return;
      }
      out.push(cursor.value);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function countMessages() {
  return withStore('messages', 'readonly', (store) =>
    reqToPromise(store.count()),
  );
}

/* ------------------------------------------------------------ token index */

/** Message ids containing `token`, as tracked by the multiEntry index. */
export async function postingIds(token) {
  return withStore('messages', 'readonly', (store) =>
    reqToPromise(store.index('byTokens').getAllKeys(IDBKeyRange.only(token))),
  );
}

/** Number of messages containing `token`. */
export async function postingCount(token) {
  return withStore('messages', 'readonly', (store) =>
    reqToPromise(store.index('byTokens').count(IDBKeyRange.only(token))),
  );
}

/* -------------------------------------------------------------- bulk ops */

export async function wipeAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['conversations', 'messages', 'meta'], 'readwrite');
    tx.objectStore('conversations').clear();
    tx.objectStore('messages').clear();
    tx.objectStore('meta').clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
