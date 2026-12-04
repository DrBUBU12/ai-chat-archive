/**
 * Export helpers. Markdown is the primary interchange format (opens in
 * Obsidian / Typora / VS Code), JSON is the lossless backup format.
 */

import { platformById } from './constants.js';

export function formatDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export function formatDay(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ROLE_LABEL = { user: '我', assistant: 'AI', system: 'System', unknown: '未知' };

export function conversationToMarkdown(conversation, messages) {
  const platform = platformById(conversation.platform);
  const lines = [];
  lines.push(`# ${conversation.title || '未命名对话'}`);
  lines.push('');
  lines.push(`- 平台：${platform.label}`);
  if (conversation.url) lines.push(`- 原始链接：${conversation.url}`);
  lines.push(`- 创建：${formatDate(conversation.createdAt) || '未知'}`);
  lines.push(`- 更新：${formatDate(conversation.updatedAt) || '未知'}`);
  lines.push(`- 消息数：${messages.length}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const message of messages) {
    const label = ROLE_LABEL[message.role] || message.role;
    const meta = [label];
    if (message.model) meta.push(message.model);
    if (message.timestamp) meta.push(formatDate(message.timestamp));
    lines.push(`## ${meta.join(' · ')}`);
    lines.push('');
    lines.push(message.content.trim());
    lines.push('');
  }

  return lines.join('\n');
}

export function conversationsToMarkdown(entries) {
  return entries
    .map(({ conversation, messages }) => conversationToMarkdown(conversation, messages))
    .join('\n\n---\n\n');
}

export function buildBackup({ conversations, messages, exportedAt = Date.now() }) {
  return {
    format: 'ai-chat-archive',
    version: 1,
    exportedAt,
    conversationCount: conversations.length,
    messageCount: messages.length,
    conversations,
    messages,
  };
}

/** Filesystem-safe filename stem. */
export function slugifyTitle(title, fallback = 'conversation') {
  const base = String(title || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return fallback;
  return base.length > 60 ? base.slice(0, 60).trim() : base;
}
