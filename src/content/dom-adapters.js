/** Provider message selectors shared by automatic capture and manual saving.
 * Never guess from page layout: navigation and the composer are not messages.
 */
(() => {
  function text(node) {
    return (node?.innerText || node?.textContent || '').replace(/\u00a0/g, ' ').trim();
  }

  function read(platform, doc = document) {
    const messages = [];
    function add(role, node, sourceId, seq) {
      const content = text(node);
      if (content) messages.push({ role, content, id: sourceId || `dom:${messages.length}`, ...(seq == null ? {} : { seq }) });
    }

    if (platform === 'deepseek') {
      const nodes = [...doc.querySelectorAll('.ds-message')];
      const keyOf = (node) => Number(node?.closest('[data-virtual-list-item-key]')?.getAttribute('data-virtual-list-item-key')) || null;
      for (let index = 0; index < nodes.length; index++) {
        const node = nodes[index];
        const answer = node.querySelector('.ds-assistant-message-main-content');
        const question = node.querySelector('.ds-collapsible-text');
        let key = keyOf(node);
        // A newly submitted user turn temporarily has key -2; the following
        // assistant already has its server id. History reload gives user=id-1.
        if (key < 0) {
          const next = keyOf(nodes[index + 1]);
          key = next > 0 ? next - 1 : null;
        }
        const id = key > 0 ? `dom:deepseek:${key}` : null;
        const seq = key > 0 ? key - 1 : null;
        if (answer) add('assistant', answer, id, seq);
        else if (question) add('user', question, id, seq);
      }
    } else if (platform === 'qwen') {
      for (const node of doc.querySelectorAll('.question-text-card, .answer-common-card .qk-markdown')) {
        const role = node.matches('.question-text-card') ? 'user' : 'assistant';
        const wrapper = node.closest('[data-chat-question-wrap], [data-chat-answers-wrap]');
        const key = wrapper?.getAttribute('data-chat-question-wrap') || wrapper?.getAttribute('data-chat-answers-wrap');
        add(role, node, key ? `dom:${key}:${role}` : null);
      }
    } else if (platform === 'kimi') {
      for (const node of doc.querySelectorAll('.chat-content-item')) {
        const role = node.matches('.chat-content-item-user') ? 'user' : 'assistant';
        const parts = [...node.querySelectorAll(role === 'user' ? '.user-content' : '.segment-assistant .markdown')];
        const content = parts.map(text).filter(Boolean).join('\n\n');
        if (!content) continue;
        const key = node.getAttribute('data-archer-id');
        messages.push({ role, content, id: key ? `dom:${key}` : `dom:${messages.length}` });
      }
    } else if (platform === 'doubao') {
      for (const node of doc.querySelectorAll('[data-testid="message_content"]')) {
        const role = node.closest('[data-message-role]')?.getAttribute('data-message-role');
        if (role !== 'user' && role !== 'assistant') continue;
        const content = [...node.querySelectorAll('[data-testid="message_text_content"]')].map(text).filter(Boolean).join('\n\n');
        if (!content) continue;
        const key = node.getAttribute('data-message-id');
        messages.push({ role, content, id: key ? `dom:${key}` : `dom:${messages.length}` });
      }
    }

    const title = (doc.title || '').replace(/^🐴\s*/, '').replace(/\s*[-|｜].*$/, '').trim();
    return { messages, title: messages.find((m) => m.role === 'user')?.content.slice(0, 80) || title || null };
  }

  function readGoogle(doc = document) {
    const answerText = (node) => text(node).replace(/\[Highlight (?:start|end)\]\s*/g, '');
    const markers = /^(AI Overview|AI 概览|AI 摘要|AI Mode|AI 模式)$/i;
    for (const heading of doc.querySelectorAll('[role="heading"], h1, h2, h3, strong')) {
      if (!markers.test(text(heading))) continue;
      // Current Google overview bounds are explicit; never fall back to SERP text.
      const region = heading.closest('[data-aioc], [data-attrid*="AIOverview" i], [data-attrid*="ai_overview" i]');
      if (region) {
        const answer = answerText(region);
        if (answer.length > text(heading).length + 3) return answer.slice(0, 40000);
      }
      let node = heading.parentElement;
      for (let depth = 0; depth < 7 && node; depth++, node = node.parentElement) {
        if (node.matches('body, main, #search, #center_col, #rso')) break;
        const answer = answerText(node);
        if (answer.length > text(heading).length + 30 && answer.length <= 40000) return answer;
      }
    }
    return '';
  }

  globalThis.__AIKB_DOM_ADAPTERS__ = { read, readGoogle };
})();
