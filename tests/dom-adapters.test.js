import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const code = readFileSync(new URL('../src/content/dom-adapters.js', import.meta.url), 'utf8');
function adapter(html) {
  const { document } = parseHTML(`<html><head><title>测试</title></head><body>${html}</body></html>`);
  const context = vm.createContext({ document });
  vm.runInContext(code, context);
  return context.__AIKB_DOM_ADAPTERS__;
}

test('DeepSeek extracts turns, excluding navigation, composer and reasoning', () => {
  const dom = adapter(`<aside><div>旧对话标题甲</div><div>旧对话标题乙</div></aside>
    <div class="ds-message"><div class="ds-collapsible-text">测试问题</div></div>
    <div class="ds-message"><div class="ds-think-content">不应归档的思考</div>
      <div class="ds-assistant-message-main-content"><p>测试回答</p></div></div>
    <textarea>尚未发送</textarea>`);
  assert.deepEqual(JSON.parse(JSON.stringify(dom.read('deepseek').messages)), [
    { role: 'user', content: '测试问题', id: 'dom:0' },
    { role: 'assistant', content: '测试回答', id: 'dom:1' },
  ]);
});

test('Qianwen captures question and answer with stable message ids', () => {
  const dom = adapter(`<aside><div>旧标题甲</div><div>旧标题乙</div></aside>
    <div data-chat-question-wrap="q1"><div class="question-text-card">提问\u00a0内容</div></div>
    <div data-chat-answers-wrap="q1"><div class="answer-common-card"><div class="qk-markdown">银杏叶片</div></div></div>`);
  const messages = dom.read('qwen').messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[0].content, '提问 内容');
  assert.equal(messages[0].id, 'dom:q1:user');
  assert.equal(messages[1].id, 'dom:q1:assistant');
});

test('DeepSeek virtualized turns retain server position and optimistic user id across reload', () => {
  const dom = adapter(`<div data-virtual-list-item-key="-2"><div class="ds-message"><div class="ds-collapsible-text">第九个问题</div></div></div>
    <div data-virtual-list-item-key="18"><div class="ds-message"><div class="ds-assistant-message-main-content">第九个回答</div></div></div>`);
  const messages = dom.read('deepseek').messages;
  assert.equal(messages[0].id, 'dom:deepseek:17');
  assert.equal(messages[0].seq, 16);
  assert.equal(messages[1].id, 'dom:deepseek:18');
  assert.equal(messages[1].seq, 17);
});

test('no recognised messages never falls back to sidebar or home page text', () => {
  const dom = adapter('<aside><div>一段侧栏内容</div><div>另一段侧栏内容</div></aside><main>欢迎使用</main>');
  assert.equal(dom.read('deepseek').messages.length, 0);
  assert.equal(dom.read('qwen').messages.length, 0);
});

test('Kimi captures final answer without thinking or input text', () => {
  const dom = adapter(`<div class="chat-content-item chat-content-item-user" data-archer-id="u1"><div class="user-content">月光问题</div></div>
    <div class="chat-content-item chat-content-item-assistant" data-archer-id="a1">
    <div class="segment-thinking"><div class="markdown">不保存思考</div></div>
    <div class="segment-assistant"><div class="markdown">月光松林</div></div></div>
    <div contenteditable="true">未发送</div>`);
  const messages = dom.read('kimi').messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[1].content, '月光松林');
  assert.equal(messages[1].id, 'dom:a1');
});

test('Doubao excludes follow-up suggestions and groups text blocks per message', () => {
  const dom = adapter(`<div data-message-role="user"><div data-testid="message_content" data-message-id="u1"><div data-testid="message_text_content">琥珀问题</div></div></div>
    <div data-message-role="assistant"><div data-testid="message_content" data-message-id="a1">
    <div data-testid="message_text_content">琥珀星河</div><div data-testid="message_text_content">测试成功</div></div>
    <div data-testid="suggest_message_item">后续建议不归档</div></div>`);
  const messages = dom.read('doubao').messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[1].content, '琥珀星河\n\n测试成功');
  assert.equal(messages[1].id, 'dom:a1');
});

test('Google reads a nested AI Overview heading in its own region only', () => {
  const dom = adapter(`<div id="search"><section data-aioc="test">
    <div role="heading"><strong>AI Overview</strong></div><p>蓝光被大气散射。</p>
    </section><div>不应保存的普通搜索结果</div></div>`);
  const answer = dom.readGoogle();
  assert.match(answer, /蓝光被大气散射/);
  assert.doesNotMatch(answer, /普通搜索结果/);
});

test('Google ordinary results and AI Mode navigation are not an AI answer', () => {
  const dom = adapter('<a>AI Mode</a><main id="search"><p>这只是普通搜索结果。'.repeat(30) + '</p></main>');
  assert.equal(dom.readGoogle(), '');
});
