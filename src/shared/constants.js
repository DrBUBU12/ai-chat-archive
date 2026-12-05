/**
 * Platform registry shared by the service worker and the UI.
 *
 * `hosts` is only used for labelling / URL matching inside the extension.
 * Actual content-script injection is declared in manifest.json.
 */
export const PLATFORMS = {
  chatgpt: {
    id: 'chatgpt', label: 'ChatGPT', short: 'GPT', color: '#10846a',
    hosts: ['chatgpt.com'],
  },
  gemini: {
    id: 'gemini', label: 'Gemini', short: 'GM', color: '#4285f4',
    hosts: ['gemini.google.com'],
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    short: 'DS',
    color: '#4d6bfe',
    hosts: ['chat.deepseek.com'],
  },
  kimi: {
    id: 'kimi',
    label: 'Kimi',
    short: 'KM',
    color: '#0f0f0f',
    hosts: ['www.kimi.com', 'kimi.moonshot.cn', 'kimi.com'],
  },
  qwen: {
    id: 'qwen',
    label: '通义千问',
    short: 'QW',
    color: '#615ced',
    hosts: ['www.qianwen.com', 'chat.qwen.ai', 'tongyi.aliyun.com', 'www.tongyi.com'],
  },
  doubao: {
    id: 'doubao',
    label: '豆包',
    short: 'DB',
    color: '#3b6ef6',
    hosts: ['www.doubao.com', 'doubao.com'],
  },
  'google-ai': {
    id: 'google-ai',
    label: 'Google AI',
    short: 'G',
    color: '#1a73e8',
    hosts: ['www.google.com', 'google.com'],
    manualOnly: true,
  },
  imported: {
    id: 'imported',
    label: '导入',
    short: 'IM',
    color: '#6b7280',
    hosts: [],
    manualOnly: true,
  },
  'google-ai-mode': {
    id: 'google-ai-mode', label: 'Google AI Mode', short: 'AI', color: '#1a73e8',
    hosts: [], manualOnly: true,
  },
};

export const PLATFORM_IDS = Object.keys(PLATFORMS);

export function platformById(id) {
  return PLATFORMS[id] || { id, label: id, short: '?', color: '#6b7280' };
}

export function platformFromHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  for (const platform of Object.values(PLATFORMS)) {
    if (platform.hosts.includes(host)) return platform.id;
  }
  return null;
}

export const DEFAULT_SETTINGS = {
  autoCapture: true,
  showFloatingButton: true,
  captureSystemPrompts: false,
  maxMessagesPerConversation: 5000,
  language: 'zh',
};

export const DB_NAME = 'ai-chat-archive';
export const DB_VERSION = 1;
export const BACKUP_FORMAT_VERSION = 1;
