/**
 * UI translations for the extension pages and the Google AI button.
 *
 * The active language is stored in settings (`language`), so every extension
 * page and the content-script button can render in the same language. This is
 * deliberately not chrome.i18n: chrome.i18n follows the browser's UI locale,
 * while we need an explicit in-app switcher.
 */

import { platformById } from './constants.js';

export const LANGUAGES = ['zh', 'en'];
export const DEFAULT_LANGUAGE = 'zh';
export const LANGUAGE_NAMES = { zh: '中文', en: 'English' };

export const MESSAGES = {
  zh: {
    'app.name': 'AI 对话档案',
    'app.logo': '识',

    'common.all': '全部',
    'common.ai': 'AI',
    'common.me': '我',
    'common.system': 'System',
    'common.unknown': '未知',
    'common.unknownTime': '未知时间',
    'common.untitled': '未命名对话',
    'common.loadFailed': '读取失败',
    'common.searchFailed': '搜索失败',
    'common.searching': '搜索中…',
    'common.noHits': '没有命中',
    'common.exportFailed': '导出失败',
    'common.importFailed': '导入失败',
    'common.saveFailed': '保存失败',
    'common.deleteFailed': '删除失败',
    'common.backupExported': '备份已导出',
    'common.unknownError': '未知错误',
    'common.webExcerpt': '网页摘录',
    'common.conversations.one': '共 {count} 个对话',
    'common.conversations.other': '共 {count} 个对话',
    'common.messages.one': '{count} 条消息',
    'common.messages.other': '{count} 条消息',
    'common.messagesShort.one': '{count} 条',
    'common.messagesShort.other': '{count} 条',

    'language.toggleTitle': '切换为英文',

    'error.conversationNotFound': '对话不存在',

    'side.openFullPage': '全页',
    'side.openFullPage.title': '打开完整页面',
    'side.search.placeholder': '搜索你问过的问题，比如「向量数据库」',
    'side.filter.aria': '按平台筛选',
    'side.saveCurrent': '保存本页对话',
    'side.saveCurrent.reading': '读取页面…',
    'side.import': '导入',
    'side.import.title': '导入 JSON / ChatGPT 导出',
    'side.export': '导出',
    'side.export.title': '备份全部数据',
    'side.empty.search':
      '没有找到匹配的对话。<br />试试更短的关键词，或者换个说法。',
    'side.empty.none':
      '还没有归档任何对话。<br />打开 ChatGPT / Gemini / DeepSeek / Kimi / 通义千问 / 豆包，<br />随便聊一句就会自动存进来。',
    'side.titleMatch': '标题命中',
    'side.noActiveTab': '没有活动标签页',
    'side.pageUnsupported': '这个页面不支持抓取，请在受支持的对话页面使用',
    'side.noMessages': '页面上没识别出对话内容，试试先滚动加载完整对话',
    'side.saved': '已保存：新增 {inserted} 条，共 {total} 条',

    'search.hits.one': '{count} 个对话命中',
    'search.hits.other': '{count} 个对话命中',
    'search.hitsShown.one': '{count} 个对话命中，显示前 {shown} 个',
    'search.hitsShown.other': '{count} 个对话命中，显示前 {shown} 个',

    'import.restored': '恢复 {conversations} 个对话 / {messages} 条消息',
    'import.imported': '导入 {conversations} 个对话，新增 {inserted} 条消息',
    'import.emptyFile': '文件是空的',
    'import.unparseable': '无法解析：既不是 JSON，也不是 JSONL',
    'import.unknownFormat': '无法识别的文件格式',
    'import.plainTitle': '导入的对话',
    'import.chatgptExport': 'ChatGPT 导出',
    'import.messageList': '消息列表',

    'dash.search.placeholder': '搜索所有对话…（⌘K）',
    'dash.filter.aria': '按平台筛选',
    'dash.import': '导入',
    'dash.exportAll': '导出全部',
    'dash.settings': '设置',
    'dash.empty.detail':
      '选择左侧的一个对话查看内容，<br />或者直接在左边搜索你问过的问题。',
    'dash.settings.title': '设置',
    'dash.settings.autoCapture': '自动归档',
    'dash.settings.autoCapture.desc': '在受支持的站点自动保存你打开的对话',
    'dash.settings.system': '保存 system prompt',
    'dash.settings.system.desc': '默认跳过，避免检索结果被系统提示词污染',
    'dash.settings.maxMessages': '每个对话最多保留消息数',
    'dash.settings.maxMessages.desc': '超长对话按最新消息截断，0 表示不限制',
    'dash.settings.wipe': '清空全部数据',
    'dash.settings.done': '完成',
    'dash.stats': '{conversations} 个对话 · {messages} 条消息',
    'dash.empty.search': '没有命中。<br />试试更短的关键词。',
    'dash.empty.none': '还没有归档任何对话。',
    'dash.original': '原始对话',
    'dash.exportMd': '导出 Markdown',
    'dash.delete': '删除',
    'dash.deleteConfirm': '确定删除「{title}」？此操作不可撤销。',
    'dash.deleted': '已删除',
    'dash.wipeConfirm': '这会清空本机保存的所有对话，且无法恢复。确定？',
    'dash.wiped': '已清空',
    'dash.exportedMd': '已导出 Markdown',
    'dash.loadConversationFailed': '读取对话失败',

    'platform.qwen': '通义千问',
    'platform.doubao': '豆包',
    'platform.imported': '导入',

    'md.platform': '平台：{platform}',
    'md.source': '原始链接：{url}',
    'md.created': '创建：{date}',
    'md.updated': '更新：{date}',
    'md.messages': '消息数：{count}',
    'md.unknown': '未知',
    'md.role.user': '我',
    'md.role.assistant': 'AI',
    'md.role.system': 'System',
    'md.role.unknown': '未知',

    'context.saveSelection': '存到 AI 对话档案',

    'google.saveButton': '存入档案',
    'google.saveButton.title': '把当前 AI 回答存进本地档案',
    'google.noOverview': '未找到 AI 概览，请先展开 AI 回答，或选中需要保存的文字',
    'google.savedSelection': '已保存选中的内容',
    'google.savedAnswer': '已保存这次 AI 回答',
    'google.saveFailed': '保存失败：{error}',
  },

  en: {
    'app.name': 'AI Chat Archive',
    'app.logo': 'A',

    'common.all': 'All',
    'common.ai': 'AI',
    'common.me': 'You',
    'common.system': 'System',
    'common.unknown': 'Unknown',
    'common.unknownTime': 'Unknown time',
    'common.untitled': 'Untitled conversation',
    'common.loadFailed': 'Failed to load',
    'common.searchFailed': 'Search failed',
    'common.searching': 'Searching…',
    'common.noHits': 'No matches',
    'common.exportFailed': 'Export failed',
    'common.importFailed': 'Import failed',
    'common.saveFailed': 'Save failed',
    'common.deleteFailed': 'Delete failed',
    'common.backupExported': 'Backup exported',
    'common.unknownError': 'Unknown error',
    'common.webExcerpt': 'Web excerpt',
    'common.conversations.one': '{count} conversation',
    'common.conversations.other': '{count} conversations',
    'common.messages.one': '{count} message',
    'common.messages.other': '{count} messages',
    'common.messagesShort.one': '{count} message',
    'common.messagesShort.other': '{count} messages',

    'language.toggleTitle': 'Switch to Chinese',

    'error.conversationNotFound': 'Conversation not found',

    'side.openFullPage': 'Full page',
    'side.openFullPage.title': 'Open the full dashboard',
    'side.search.placeholder': 'Search what you asked, e.g. “vector database”',
    'side.filter.aria': 'Filter by platform',
    'side.saveCurrent': 'Save this page',
    'side.saveCurrent.reading': 'Reading page…',
    'side.import': 'Import',
    'side.import.title': 'Import JSON / ChatGPT export',
    'side.export': 'Export',
    'side.export.title': 'Back up all data',
    'side.empty.search': 'No matching conversations.<br />Try a shorter keyword or a different phrasing.',
    'side.empty.none':
      'Nothing archived yet.<br />Open ChatGPT / Gemini / DeepSeek / Kimi / Qwen / Doubao,<br />and any chat will be saved automatically.',
    'side.titleMatch': 'Title match',
    'side.noActiveTab': 'No active tab',
    'side.pageUnsupported': 'This page is not supported. Open a supported chat page.',
    'side.noMessages': 'No conversation found on this page. Try scrolling to load the full chat.',
    'side.saved': 'Saved: {inserted} new, {total} total',

    'search.hits.one': '{count} conversation matched',
    'search.hits.other': '{count} conversations matched',
    'search.hitsShown.one': '{count} conversation matched, showing the first {shown}',
    'search.hitsShown.other': '{count} conversations matched, showing the first {shown}',

    'import.restored': 'Restored conversations: {conversations} · messages: {messages}',
    'import.imported': 'Imported conversations: {conversations} · new messages: {inserted}',
    'import.emptyFile': 'The file is empty',
    'import.unparseable': 'Could not parse the file: it is neither JSON nor JSONL',
    'import.unknownFormat': 'Unrecognized file format',
    'import.plainTitle': 'Imported conversation',
    'import.chatgptExport': 'ChatGPT export',
    'import.messageList': 'Message list',

    'dash.search.placeholder': 'Search all conversations… (⌘K)',
    'dash.filter.aria': 'Filter by platform',
    'dash.import': 'Import',
    'dash.exportAll': 'Export all',
    'dash.settings': 'Settings',
    'dash.empty.detail':
      'Select a conversation on the left to view it,<br />or search what you asked right there.',
    'dash.settings.title': 'Settings',
    'dash.settings.autoCapture': 'Auto-archive',
    'dash.settings.autoCapture.desc': 'Automatically save conversations you open on supported sites',
    'dash.settings.system': 'Save system prompts',
    'dash.settings.system.desc': 'Skipped by default so system prompts do not pollute search results',
    'dash.settings.maxMessages': 'Max messages per conversation',
    'dash.settings.maxMessages.desc': 'Long chats keep the newest messages; 0 means no limit',
    'dash.settings.wipe': 'Erase all data',
    'dash.settings.done': 'Done',
    'dash.stats': 'Conversations: {conversations} · Messages: {messages}',
    'dash.empty.search': 'No matches.<br />Try a shorter keyword.',
    'dash.empty.none': 'Nothing archived yet.',
    'dash.original': 'Original chat',
    'dash.exportMd': 'Export Markdown',
    'dash.delete': 'Delete',
    'dash.deleteConfirm': 'Delete “{title}”? This cannot be undone.',
    'dash.deleted': 'Deleted',
    'dash.wipeConfirm': 'This erases every conversation saved on this device and cannot be undone. Continue?',
    'dash.wiped': 'Erased',
    'dash.exportedMd': 'Markdown exported',
    'dash.loadConversationFailed': 'Failed to load conversation',

    'platform.qwen': 'Qwen',
    'platform.doubao': 'Doubao',
    'platform.imported': 'Imported',

    'md.platform': 'Platform: {platform}',
    'md.source': 'Source: {url}',
    'md.created': 'Created: {date}',
    'md.updated': 'Updated: {date}',
    'md.messages': 'Messages: {count}',
    'md.unknown': 'Unknown',
    'md.role.user': 'You',
    'md.role.assistant': 'AI',
    'md.role.system': 'System',
    'md.role.unknown': 'Unknown',

    'context.saveSelection': 'Save to AI Chat Archive',

    'google.saveButton': 'Save to archive',
    'google.saveButton.title': 'Save this AI answer to the local archive',
    'google.noOverview': 'No AI Overview found. Expand the AI answer or select the text to save.',
    'google.savedSelection': 'Selection saved',
    'google.savedAnswer': 'AI answer saved',
    'google.saveFailed': 'Save failed: {error}',
  },
};

let currentLanguage = DEFAULT_LANGUAGE;

export function normalizeLanguage(value) {
  return value === 'en' ? 'en' : 'zh';
}

export function getLanguage() {
  return currentLanguage;
}

/** Set the module language; DOM pages should also call applyDocumentLanguage. */
export function setLanguage(language) {
  currentLanguage = normalizeLanguage(language);
  return currentLanguage;
}

export function htmlLang(language = currentLanguage) {
  return normalizeLanguage(language) === 'zh' ? 'zh-CN' : 'en';
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

/**
 * Translate a key. `language` overrides the module language, which is useful
 * in the service worker when exporting with the stored UI language.
 */
export function t(key, vars, language) {
  const lang = normalizeLanguage(language || currentLanguage);
  const dict = MESSAGES[lang] || MESSAGES[DEFAULT_LANGUAGE];
  const template = dict[key] ?? MESSAGES[DEFAULT_LANGUAGE][key] ?? key;
  return interpolate(template, vars);
}

/** Plural-aware translation: looks up `<key>.one` / `<key>.other`. */
export function tCount(key, count, vars = {}, language) {
  const suffix = Number(count) === 1 ? 'one' : 'other';
  return t(`${key}.${suffix}`, { count, ...vars }, language);
}

/** Platform names that differ between the two languages (product brands). */
export function platformLabel(id, language) {
  const meta = platformById(id);
  const translated = t(`platform.${meta.id}`, null, language);
  return translated === `platform.${meta.id}` ? meta.label : translated;
}

/** Titles stored by older captures may be the Chinese placeholder. */
export function titleOrFallback(title, language) {
  const value = typeof title === 'string' ? title.trim() : '';
  if (value && value !== '未命名对话' && value !== 'Untitled conversation') {
    return value;
  }
  return t('common.untitled', null, language);
}

/** Replace text in elements marked with data-i18n / data-i18n-html etc. */
export function localizeDocument(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of root.querySelectorAll('[data-i18n-html]')) {
    element.innerHTML = t(element.dataset.i18nHtml);
  }
  for (const element of root.querySelectorAll('[data-i18n-placeholder]')) {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  }
  for (const element of root.querySelectorAll('[data-i18n-title]')) {
    element.title = t(element.dataset.i18nTitle);
  }
  for (const element of root.querySelectorAll('[data-i18n-aria-label]')) {
    element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
  }
}
