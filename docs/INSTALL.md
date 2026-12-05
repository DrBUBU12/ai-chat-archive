# 安装与分发

中文 | [English](INSTALL.en.md)

## 自己用（开发时）

1. 打开 `chrome://extensions`
2. 右上角打开「开发者模式」
3. 点「加载已解压的扩展程序」，选择仓库根目录（里面有 `manifest.json`）
4. 工具栏会出现「AI 对话档案」图标；点一下打开侧边栏

改代码后，回到 `chrome://extensions` 点该扩展卡片上的刷新按钮即可生效。
改了 `manifest.json` 或 content script 时，还要刷新已经打开的对话页面。

## 给其他人用

```bash
npm run package
```

会生成 `dist/ai-chat-archive-vX.Y.Z.zip`。对方：

1. 解压 zip 到任意目录
2. `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选中解压目录

> 为什么不用 `.crx`：Chrome 现在会拦截非商店来源的 crx 安装，解压加载是最省事、最不容易被拦的方式。

## 兼容性

- Chrome / Edge 116 及以上（`sidePanel` API 与 content script 的 `world: "MAIN"`）
- 不支持 Firefox / Safari：用到了 Chrome 专有的 `sidePanel` 与 `chrome.scripting` 语义

## 权限说明

| 权限 | 用途 |
|---|---|
| `sidePanel` | 右侧常驻搜索栏 |
| `tabs` | 读取当前标签页以「保存本页对话」、打开原始对话 |
| `contextMenus` | 划词右键「存到 AI 对话档案」 |
| `unlimitedStorage` | IndexedDB 里存大量对话 |
| `host_permissions` | 在 4 个对话站点注入抓取脚本、在 Google 搜索页注入按钮 |

扩展不读取 cookie、不发送任何网络请求到第三方，所有数据留在本机。
