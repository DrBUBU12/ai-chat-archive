# Capture, debugging and site adapters

English | [中文](ADAPTERS.zh.md)

## Automatic archiving

The six chat sites use DOM capture; the original four also use a network path. The service worker normalizes both and writes to IndexedDB:

1. `capture-main.js` observes the JSON responses of fetch/XHR requests the page already makes, and `shared/payload.js` recognises message arrays in them. It never makes extra requests to site APIs and never reads cookies. This path does not parse SSE.
2. `dom-adapters.js` extracts roles and text from each site's message containers; `content-script.js` watches page changes and saves automatically after the text has been stable for about 1.2 seconds. Streaming may store an intermediate version first; a stable message ID later updates the same answer in place.

The second path is also used by the side panel's "Save this page". When no message container is found it returns an empty result rather than guessing at sidebar, navigation or composer text.

| Site | Current DOM selectors |
|---|---|
| ChatGPT `chatgpt.com` | `[data-message-author-role]` with `.whitespace-pre-wrap` / `.markdown`; guest UI uses `[data-conversation-transcript] [data-message-role]` and `data-user-message-copy` / `data-assistant-markdown-root`. Provider message IDs preserve streaming updates. |
| Gemini `gemini.google.com` | `user-query .query-text-line` and `model-response message-content .markdown`; skips screen-reader duplicate labels, thinking and action controls. |
| DeepSeek | `.ds-collapsible-text` (user) and `.ds-assistant-message-main-content` (answer) inside `.ds-message`; thinking blocks are excluded, and virtual-list message keys preserve positions |
| Qwen `www.qianwen.com` | `.question-text-card` and `.answer-common-card .qk-markdown`; role comes from the container, message ID from the question/answer wrapper node |
| Kimi | `.user-content` and `.segment-assistant .markdown` inside `.chat-content-item`; thinking segments are excluded |
| Doubao | `message_text_content` inside `[data-testid="message_content"]`; role comes from `data-message-role`; suggested follow-up questions are excluded |

Both network capture and automatic DOM capture respect the "Auto-archive" setting. Manual saving still works when it is off.

The background serializes capture per conversation; message IDs and aliases update the same turn, while position, role and text merge the same message across both sources. Identical text in different turns is kept in each turn. The stored-message cap takes effect on later captures and deletes the oldest excess messages.

## Google AI Overview and AI Mode

`google-ai.js` saves only after you click "Save to archive"; it never auto-archives searches.

- Selected text takes priority.
- Without a selection, `dom-adapters.js` locates the local region around an AI Overview / AI 概览 heading, preferring Google's `data-aioc` boundary.
- If no AI block is found, it prompts you to expand the answer or select text; it never saves the whole ordinary SERP.
- Saving the same search query again updates that record instead of adding a duplicate.

AI Mode uses its own platform filter. It captures prompt headings and answer columns inside `aim-mars-turn-root`, excludes source panels, hidden feedback and controls, and saves all rendered turns. The `mtid` URL parameter identifies a thread across follow-ups and page reloads; without it, the first prompt is used as a fallback key. Re-saving updates the same thread. The side panel also supports manual saving.

## When a site changes

1. Open a test conversation with no sensitive content and send two ordinary turns.
2. Check text, roles and message counts in the dashboard. Refresh the page and check again; repeating a manual save must not create duplicate messages.
3. Inspect the message DOM in developer tools and update the relevant selectors in `dom-adapters.js`. Do not restore layout- or text-length-based guessing.
4. If the JSON network path broke, inspect the message-array fields in the response, update `shared/payload.js` and `shared/normalize.js`, and add a regression test with a redacted sample.
5. Run `npm ci`, `npm test`, reload the extension in `chrome://extensions`, then refresh the site page to verify. Reloading the extension alone does not update scripts already running in open pages.

When adding a domain, update the permissions and matches in `manifest.json`, the hosts in `shared/constants.js`, and the hostname mapping in `content-script.js`.

## Limitations and acceptance notes

The DOM path can only read messages the site has already rendered. Very long conversations may be virtualized, collapsed or loaded on demand; scroll to load the part you want to keep. A short-conversation test is not a guarantee of complete history backfill. Attachments, images and raw audio/video content were outside this round's plain-text acceptance scope.

Test results for Qwen, Kimi, Doubao and DeepSeek are kept in a local test archive that is not committed. Legacy domains (`chat.qwen.ai`, `tongyi.aliyun.com`, `kimi.moonshot.cn`, etc.) were not individually re-verified in this round.

ChatGPT guest conversations may disappear from the website after a refresh; text already archived locally remains available. Logged-in ChatGPT history was not verified in this acceptance run.
