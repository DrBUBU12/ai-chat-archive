/**
 * Export helpers. Markdown is the primary interchange format (opens in
 * Obsidian / Typora / VS Code), JSON is the lossless backup format.
 */

import { t, platformLabel, titleOrFallback } from './i18n.js';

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

const ROLE_KEYS = {
  user: 'md.role.user',
  assistant: 'md.role.assistant',
  system: 'md.role.system',
  unknown: 'md.role.unknown',
};

export function conversationToMarkdown(conversation, messages, language) {
  const unknown = t('md.unknown', null, language);
  const lines = [];
  lines.push(`# ${titleOrFallback(conversation.title, language)}`);
  lines.push('');
  lines.push(
    `- ${t('md.platform', { platform: platformLabel(conversation.platform, language) }, language)}`,
  );
  if (conversation.url) lines.push(`- ${t('md.source', { url: conversation.url }, language)}`);
  lines.push(`- ${t('md.created', { date: formatDate(conversation.createdAt) || unknown }, language)}`);
  lines.push(`- ${t('md.updated', { date: formatDate(conversation.updatedAt) || unknown }, language)}`);
  lines.push(`- ${t('md.messages', { count: messages.length }, language)}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const message of messages) {
    const label = t(ROLE_KEYS[message.role] || 'md.role.unknown', null, language);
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

export function conversationsToMarkdown(entries, language) {
  return entries
    .map(({ conversation, messages }) => conversationToMarkdown(conversation, messages, language))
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
