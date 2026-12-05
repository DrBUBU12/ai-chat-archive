import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const read = (name) => readFileSync(new URL(`../src/content/${name}.js`, import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
async function page(html, href, selection = '') {
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  let listener;
  const sent = [];
  const context = vm.createContext({
    document, window: { getSelection: () => selection }, location: { href }, URL,
    chrome: { runtime: {
      onMessage: { addListener: (fn) => { listener = fn; } },
      async sendMessage(message) {
        sent.push(message);
        return message.type === 'settings:get' ? { ok: true, settings: { language: 'en' } } : { ok: true };
      },
    } },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: (fn) => fn(), setTimeout() {},
  });
  vm.runInContext(read('dom-adapters'), context);
  vm.runInContext(read('google-ai'), context);
  await settle();
  return { document, sent, extract: () => {
    let result;
    listener({ type: 'extract-dom' }, {}, (r) => { result = r; });
    return result;
  } };
}
const modeHtml = `<div data-xid="aim-mars-turn-root">
  <span jsname="eFVkfb">First prompt</span><div data-scope-id="turn"><div data-container-id="main-col"><p>First answer</p></div></div>
  <span jsname="eFVkfb">Follow-up</span><div data-scope-id="turn"><div data-container-id="main-col"><p>Second answer</p></div></div>
</div>`;

test('AI Mode is manual only; button and sidepanel extraction return the entire rendered conversation', async () => {
  const p = await page(modeHtml, 'https://www.google.com/search?udm=50&q=Follow-up&mtid=thread');
  assert.equal(p.sent.filter(m => m.type === 'capture').length, 0);
  const extracted = p.extract();
  assert.equal(extracted.platform, 'google-ai-mode');
  assert.equal(extracted.title, 'First prompt');
  assert.equal(extracted.messages.length, 4);
  p.document.getElementById('aikb-save-button').click();
  await settle();
  const payload = p.sent.find(m => m.type === 'capture').payload;
  assert.equal(payload.messages.length, 4);
  assert.equal(payload.platform, 'google-ai-mode');
  assert.equal(payload.source, 'manual');
});

test('Google selection takes priority without overwriting a whole answer message id', async () => {
  const p = await page(modeHtml, 'https://www.google.com/search?udm=50&q=First&mtid=thread', 'Selected excerpt');
  p.document.getElementById('aikb-save-button').click();
  await settle();
  const payload = p.sent.find(m => m.type === 'capture').payload;
  assert.equal(payload.messages.length, 1);
  assert.equal(payload.messages[0].content, 'Selected excerpt');
  assert.equal(payload.messages[0].id, undefined);
});

test('ordinary search and an empty AI Mode never save unrelated page text', async () => {
  for (const url of ['https://www.google.com/search?q=none', 'https://www.google.com/search?udm=50&q=none']) {
    const p = await page('<main>Ordinary search results</main>', url);
    p.document.getElementById('aikb-save-button').click();
    await settle();
    assert.equal(p.sent.filter(m => m.type === 'capture').length, 0);
    assert.equal(p.extract().messages.length, 0);
  }
});
