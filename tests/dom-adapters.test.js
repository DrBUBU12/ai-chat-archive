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

test('ChatGPT captures only visible message bodies with stable ids across streaming', () => {
  const dom = adapter(`<aside>Private thread title</aside>
    <div data-message-author-role="user" data-message-id="u1"><div class="whitespace-pre-wrap">Hello GPT</div><button>Edit</button></div>
    <div data-message-author-role="assistant" data-message-id="a1"><div class="thinking">Reasoning omitted</div><div class="markdown"><p>Hello</p></div><button>Copy</button></div>
    <div data-message-author-role="system"><div class="markdown">System omitted</div></div>
    <div contenteditable="true">Draft omitted</div>`);
  const messages = dom.read('chatgpt').messages;
  assert.deepEqual(Array.from(messages, (m) => [m.role, m.content, m.id]), [
    ['user', 'Hello GPT', 'dom:chatgpt:u1'], ['assistant', 'Hello', 'dom:chatgpt:a1'],
  ]);
});

test('Gemini excludes screen-reader duplicates, thinking and footer controls', () => {
  const dom = adapter(`<aside>Private thread title</aside>
    <user-query><div class="query-content" id="user-query-content-0"><div class="query-text"><h5>You said Hello</h5><p class="query-text-line">Hello</p><p class="query-text-line">Gemini</p></div></div><button>Edit</button></user-query>
    <model-response><thinking-overlay>Thinking omitted</thinking-overlay><h6>Gemini said</h6><message-content id="message-content-id-r_123"><div class="markdown"><p>翡翠松林</p></div></message-content><button>Copy</button></model-response>
    <div contenteditable="true">Draft omitted</div>`);
  const messages = dom.read('gemini').messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[0].content, 'Hello\n\nGemini');
  assert.equal(messages[0].id, 'dom:gemini:user-query-content-0');
  assert.equal(messages[1].content, '翡翠松林');
  assert.equal(messages[1].id, 'dom:gemini:message-content-id-r_123');
});

test('AI Mode reads all turns in order without thread list, citations panel or feedback form', () => {
  const dom = adapter(`<aside><span jsname="eFVkfb">Other thread</span></aside>
    <div data-xid="aim-mars-turn-root">
      <span jsname="eFVkfb">Why leaves?</span>
      <div data-scope-id="turn"><div data-container-id="main-col"><p>Leaves [Highlight start] change [Highlight end] color.</p><button>Copy</button><div data-ignore-copy>Feedback form</div></div><div data-container-id="rhs-col">Sources panel</div></div>
      <span jsname="eFVkfb">Summarize</span>
      <div data-scope-id="turn"><div data-container-id="main-col"><p>Short answer.</p></div></div>
    </div><textarea>Draft</textarea>`);
  const chat = dom.readGoogleMode();
  assert.equal(chat.messages.length, 4);
  assert.deepEqual(Array.from(chat.messages, (m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(chat.title, 'Why leaves?');
  assert.equal(chat.messages[3].id, 'dom:google-mode:3');
  assert.match(chat.messages[1].content, /Leaves/);
  assert.doesNotMatch(chat.messages.map(m => m.content).join(' '), /Highlight|Feedback|Sources|Copy|Other thread|Draft/);
});

test('empty new provider pages and ordinary search produce no conversation', () => {
  const dom = adapter('<aside>Earlier chat</aside><main><h1>Welcome</h1></main><textarea>Draft</textarea>');
  for (const provider of ['chatgpt', 'gemini']) assert.equal(dom.read(provider).messages.length, 0);
  assert.equal(dom.readGoogleMode().messages.length, 0);
});

test('ChatGPT guest transcript uses explicit roles and excludes actions and ads', () => {
  const dom = adapter(`<ol data-conversation-transcript>
    <li data-message-role="user" id="u1"><h4>You said</h4><p data-user-message-copy>Hello guest</p><button>Edit</button></li>
    <li data-message-role="assistant" id="a1"><div data-assistant-markdown-root><p>琉璃星海</p></div><section data-conversation-ads-supplement>Advertisement</section><div data-message-actions>Copy</div></li></ol>`);
  assert.deepEqual(Array.from(dom.read('chatgpt').messages, m => [m.role, m.content, m.id]), [
    ['user', 'Hello guest', 'dom:chatgpt:u1'], ['assistant', '琉璃星海', 'dom:chatgpt:a1'],
  ]);
});

test('AI Mode excludes hidden feedback, tooltips and citation controls from cloned answer', () => {
  const dom = adapter(`<div data-xid="aim-mars-turn-root"><span jsname="eFVkfb">Question</span>
    <div data-scope-id="turn"><div data-container-id="main-col"><p>Real answer</p>
    <div style="display: none;">Feedback copy of chat</div><div aria-hidden="true">Share tooltip</div>
    <span data-suuid="citation">Source +2</span><div data-subtree="aimba">More actions</div></div></div></div>`);
  assert.equal(dom.readGoogleMode().messages[1].content, 'Real answer');
});
