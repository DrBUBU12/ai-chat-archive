import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

test('network relay tolerates synchronously invalidated extension contexts after reload', () => {
  const { document } = parseHTML('<html><body></body></html>');
  const handlers = {};
  const window = { addEventListener: (name, handler) => { handlers[name] = handler; } };
  let attempts = 0;
  const context = vm.createContext({
    document, window, location: { hostname: 'chat.deepseek.com' },
    chrome: { runtime: {
      sendMessage() { attempts++; throw new Error('Extension context invalidated.'); },
      onMessage: { addListener() {} },
    } },
    MutationObserver: class { observe() {} },
    setTimeout() {}, clearTimeout() {},
  });
  vm.runInContext(readFileSync(new URL('../src/content/content-script.js', import.meta.url), 'utf8'), context);
  assert.doesNotThrow(() => handlers.message({ source: window, data: {
    __aikb: true, kind: 'network', text: 'x'.repeat(100), url: '/test',
  } }));
  assert.equal(attempts, 1);
});
