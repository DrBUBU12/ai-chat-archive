# AI Chat Archive

English | [中文](README.zh.md)

Archive conversations scattered across web AI chat apps into a single, full-text-searchable archive **on your own machine**.

- Auto-archive: ChatGPT, Gemini, DeepSeek, Kimi, Qwen, Doubao
- Manual capture: AI Overview / AI Mode on Google search pages (saved only when you click "Save to archive")
- Fully local: data lives in the browser's IndexedDB; nothing is sent to any server
- Full-text search: Chinese tokenization plus a 2-gram hybrid, so you can find content even when you forget the exact wording
- Export: Markdown per conversation, full JSON backup, and import back
- Interface language: switch between Chinese and English at any time

## Screenshot

![AI Chat Archive side panel](docs/images/sidepanel.png)

The side panel in English, showing conversations archived from ChatGPT, Gemini, DeepSeek, Google AI and other supported sites.

## Install (development / personal use)

```bash
# 1. Open Chrome
chrome://extensions

# 2. Turn on "Developer mode" in the top-right corner
# 3. Click "Load unpacked" and select this repository root (the folder with manifest.json)
```

Clicking the toolbar icon opens the **side panel** for quick search; click "Full page" in the side panel header to open the full dashboard.

## Usage

1. Open ChatGPT / Gemini / DeepSeek / Kimi / Qwen / Doubao as usual. Conversations are archived locally as you chat.
2. Type keywords in the side panel; results are grouped by conversation. Click one to jump to the original page (imported conversations open in the dashboard).
3. If a page is not captured automatically, click "Save this page" at the bottom of the side panel to fall back to a DOM scrape.
4. For Google AI Overview or AI Mode, click "Save to archive" in the bottom-right corner. AI Mode saves all rendered turns in the current thread; save again after a follow-up to update it.

### Switching language

Use the **EN / 中** button in the side panel header or the dashboard header. The choice is saved with your data, applies to every extension page, the Google AI button, and exported Markdown, and the Chinese and English docs are linked at the top of each page.

## Where the data is, and how to back it up

Everything is stored in the extension's own IndexedDB database (`ai-chat-archive`), which follows your Chrome profile.

- Export one conversation as Markdown: dashboard → open the conversation → "Export Markdown"
- Full backup: side panel / dashboard → "Export", which produces JSON
- Moving to another computer: install the extension → "Import" that JSON

**Note**: uninstalling the extension or clearing browser data also clears the archive. Export important content regularly.

## Known limitations

- Capture depends on each site's own APIs and DOM, so major site redesigns may break it. When that happens, use "Save this page" as a fallback; see [docs/ADAPTERS.md](docs/ADAPTERS.md) for details.
- Google AI Overview and AI Mode are saved manually. AI Mode captures only rendered turns in the open thread, without fetching other threads.
- Claude, X (Grok), Meta AI and similar platforms are not supported yet because the author does not have accounts there. This is a testing-access limitation, not a technical one; pull requests adding adapters (tested against a real logged-in account) are welcome.
- No tags, notes, or cloud sync in v1.

## Structure

```
manifest.json
src/background/   service worker: storage, search, import/export
src/content/      MAIN-world network hook, DOM fallback, Google AI button
src/sidepanel/    side panel
src/dashboard/    full-page dashboard
src/shared/       tokenizer, scoring, normalization, formatting, i18n (unit-testable)
tests/            node --test
```

Run tests: run `npm ci` to install dev dependencies, then `npm test`.\
Package for sharing: `npm run package`

Automatic capture only covers text the site has already loaded and rendered; very long conversations may need scrolling to load.

ChatGPT guest conversations may disappear from the website after a refresh; text already archived locally remains available. Logged-in ChatGPT history was not verified in this acceptance run.

## Regression tests for failures

Whenever a failure is found, add a corresponding regression test in `tests/` and include it with the fix:

- Build a minimal, redacted example from the failing case, preserving the conditions that triggered it, such as DOM structure, URL parameters, and page state. Briefly describe the original failure in the test name or a comment.
- Confirm that the test fails before the fix and passes afterward. Assert the expected result and exclude unrelated content where relevant.
- Run `npm test`. For site capture failures, also reload the extension, refresh the affected page, and verify the fix in the real browser; a simplified fixture does not cover every live page variation.
