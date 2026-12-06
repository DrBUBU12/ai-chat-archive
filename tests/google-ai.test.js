import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const read = (name) => readFileSync(new URL(`../src/content/${name}.js`, import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
async function page(html, href, selection = '') {
  const { document, MutationObserver } = parseHTML(`<html><body>${html}</body></html>`);
  const location = { href };
  let listener;
  const sent = [];
  const context = vm.createContext({
    document, window: { getSelection: () => selection }, location, URL,
    chrome: { runtime: {
      onMessage: { addListener: (fn) => { listener = fn; } },
      async sendMessage(message) {
        sent.push(message);
        return message.type === 'settings:get' ? { ok: true, settings: { language: 'en' } } : { ok: true };
      },
    } },
    MutationObserver,
    requestAnimationFrame: (fn) => fn(), setTimeout() {},
  });
  vm.runInContext(read('dom-adapters'), context);
  vm.runInContext(read('google-ai'), context);
  await settle();
  return { document, location, sent, extract: () => {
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

test('AI Overview saves when ordinary search also contains an empty AI Mode shell', async () => {
  const p = await page(`<section data-aioc="overview"><div role="heading"><strong>AI Overview</strong></div>
    <p>最大匹配、最短路径和最大概率路径是基于词典的分词算法。</p></section>
    <div data-xid="aim-mars-turn-root" data-sticky-thread="true"></div>
    <main>Unrelated search results</main>`, 'https://www.google.com/search?q=分词算法');
  const extracted = p.extract();
  assert.equal(extracted.platform, 'google-ai');
  assert.equal(extracted.title, '分词算法');
  assert.equal(extracted.messages.length, 2);
  assert.equal(extracted.messages[0].content, '分词算法');
  assert.match(extracted.messages[1].content, /最大概率路径/);
  assert.doesNotMatch(extracted.messages[1].content, /Unrelated/);
  p.document.getElementById('aikb-save-button').click();
  await settle();
  const payload = p.sent.find(m => m.type === 'capture').payload;
  assert.equal(payload.platform, 'google-ai');
  assert.equal(payload.messages.length, 2);
  assert.match(payload.messages[1].content, /最大概率路径/);
});

test('rendered AI Mode turns identify the mode even without udm in the URL', async () => {
  const p = await page(modeHtml, 'https://www.google.com/search?q=Follow-up&mtid=thread');
  const extracted = p.extract();
  assert.equal(extracted.platform, 'google-ai-mode');
  assert.equal(extracted.messages.length, 4);
  assert.equal(extracted.title, 'First prompt');
});

test('Google hiding the existing save button is repaired without a child-list mutation', async () => {
  const p = await page(modeHtml, 'https://www.google.com/search?udm=50&q=Follow-up&mtid=thread');
  const button = p.document.getElementById('aikb-save-button');
  for (let i = 0; i < 2; i++) {
    // Linkedom reports setAttribute mutations, but not edits to an existing
    // CSSStyleDeclaration. Both update the style attribute in a browser.
    button.setAttribute('style', `${button.style.cssText};display:none`);
    await settle();
    assert.notEqual(button.style.display, 'none');
    assert.equal(p.document.querySelectorAll('#aikb-save-button').length, 1);
  }
  assert.equal(p.sent.filter(m => m.type === 'capture').length, 0);
  button.click();
  await settle();
  assert.equal(p.sent.find(m => m.type === 'capture').payload.messages.length, 4);
});

test('Overview follow-up navigation restores the button and saves the initial turn outside the AI Mode root', async () => {
  const p = await page(`<section><div jsname="DN6end"><span role="heading">
    <span>You said: 分词算法</span><span jsname="bBnnxd" aria-hidden="true">分词算法</span></span></div>
    <div data-aioc="overview" data-scope-id="turn"><div role="heading">AI Overview</div>
      <div data-container-id="main-col"><p>最大匹配、最短路径和最大概率路径。</p><button>Copy</button></div>
      <div data-container-id="rhs-col">Unrelated sources</div></div></section>
    <div data-xid="aim-mars-turn-root"></div><main>Unrelated search results</main>`,
  'https://www.google.com/search?q=分词算法');
  const button = p.document.getElementById('aikb-save-button');
  assert.equal(p.extract().platform, 'google-ai');
  p.document.querySelector('[data-xid="aim-mars-turn-root"]').innerHTML =
    `<span jsname="eFVkfb">详细解释一下最短路径法</span><div data-scope-id="turn">
      <div data-container-id="main-col"><p>用词图寻找词数最少的路径。</p></div></div>`;
  p.location.href = 'https://www.google.com/search?q=分词算法&udm=50&mtid=thread';
  await settle();
  // Google hides body children after the transition; no node is removed.
  button.setAttribute('style', `${button.style.cssText};display:none`);
  await settle();
  assert.notEqual(button.style.display, 'none');
  assert.equal(p.sent.filter(m => m.type === 'capture').length, 0);
  const extracted = p.extract();
  assert.equal(extracted.platform, 'google-ai-mode');
  assert.equal(extracted.title, '分词算法');
  assert.deepEqual(Array.from(extracted.messages, m => [m.role, m.content]), [
    ['user', '分词算法'], ['assistant', '最大匹配、最短路径和最大概率路径。'],
    ['user', '详细解释一下最短路径法'], ['assistant', '用词图寻找词数最少的路径。'],
  ]);
  button.click();
  await settle();
  const payload = p.sent.find(m => m.type === 'capture').payload;
  assert.equal(payload.messages.length, 4);
  assert.doesNotMatch(payload.messages.map(m => m.content).join(' '), /You said|Copy|Unrelated/);
});
