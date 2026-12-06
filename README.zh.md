# AI 对话档案

[English](README.md) | 中文

把散落在各家网页端的对话，在**本机**归档成一份可全文检索的档案。

- 自动归档：ChatGPT、Gemini、DeepSeek、Kimi、通义千问、豆包
- 手动记录：Google 搜索页的 AI Overview / AI Mode（只在点「存入档案」时保存）
- 纯本地：数据存在浏览器 IndexedDB 里，不经过任何服务器
- 全文检索：中文分词 + 2-gram 混合，能搜到"记不清原词"的内容
- 导出：单个对话 Markdown、全量 JSON 备份，可再导入
- 界面语言：中文 / English 随时切换

## 界面截图

![AI 对话档案侧边栏](docs/images/sidepanel.png)

英文界面下的侧边栏，展示来自 ChatGPT、Gemini、DeepSeek、Google AI 等站点的归档记录。

## 安装（开发/自用）

```bash
# 1. 打开 Chrome
chrome://extensions

# 2. 右上角开启「开发者模式」
# 3. 点「加载已解压的扩展程序」，选择本仓库根目录（含 manifest.json）
```

点工具栏图标会打开**侧边栏**，随时搜索；点侧边栏右上角「全页」打开完整管理页。

## 使用

1. 正常打开 ChatGPT / Gemini / DeepSeek / Kimi / 通义千问 / 豆包聊天，聊过的对话会自动存进本地库。
2. 在侧边栏输入关键词，结果按对话聚合，点一条会跳到原始页面（导入的对话则在全页里打开）。
3. 某个页面自动抓不到时，点侧边栏底部「保存本页对话」，用页面 DOM 兜底抓一次。
4. Google AI Overview 或 AI Mode：点右下角「存入档案」。AI Mode 会保存当前线程已渲染的全部问答；追问后再次保存即可更新。

### 切换语言

点侧边栏或全页右上角的 **EN / 中** 按钮即可切换中文和 English。选择会随数据保存，并应用到所有扩展页面、Google 页面上的「存入档案」按钮以及导出的 Markdown；每个文档顶部都提供中英文互链。

## 数据在哪、怎么备份

所有内容都存在扩展自己的 IndexedDB（`ai-chat-archive`）中，跟着 Chrome 用户配置走。

- 单个对话导出 Markdown：全页 → 打开对话 → 「导出 Markdown」
- 全量备份：侧边栏 / 全页 → 「导出」，得到 JSON
- 换电脑：装好扩展 → 「导入」那个 JSON

**注意**：卸载扩展或清除浏览器数据会一起清掉档案。重要内容请定期导出备份。

## 已知限制

- 抓取依赖各站点自己的接口和 DOM，站点改版后可能失效。失效时先用「保存本页对话」兜底，细节见 [docs/ADAPTERS.zh.md](docs/ADAPTERS.zh.md)。
- Google AI Overview 和 AI Mode 使用手动保存；AI Mode 只采集当前线程已渲染的问答，不读取其他线程。
- Claude、X（Grok）、Meta AI 等平台暂未支持，是因为作者没有这些平台的账号，无法进行真实登录态测试；这是测试条件限制，并非技术上无法支持，欢迎大家提交 PR 增加适配支持（需在真实登录账号下测试通过）。
- 不做标签、笔记、云同步（v1 范围）。

## 结构

```
manifest.json
src/background/   service worker：存储、检索、导入导出
src/content/      MAIN world 网络钩子、DOM 兜底、Google AI 按钮
src/sidepanel/    侧边栏
src/dashboard/    全页
src/shared/       分词、评分、归一化、格式化、界面语言（可单测）
tests/            node --test
```

运行测试：先执行 `npm ci` 安装开发依赖，再执行 `npm test`。
打包分享：`npm run package`

自动抓取只覆盖网站已经加载、渲染的文本；超长对话需要滚动加载。

ChatGPT 访客对话刷新后可能从网站消失，已存入本地档案的文本仍然保留。本轮未实测登录态 ChatGPT 历史会话。

## 失败案例与回归测试

以后发现失败案例时，应在 `tests/` 中增加对应的回归测试，并随修复一起提交：

- 从实际失败案例中提取最小、脱敏的样例，保留触发问题的条件，例如 DOM 结构、URL 参数和页面状态。在测试名称或注释中简要说明原始故障。
- 确认测试在修复前失败、修复后通过；断言预期结果，涉及内容抓取时还应检查没有混入无关内容。
- 运行 `npm test`。涉及站点抓取的问题，还应重新加载扩展、刷新受影响页面，在真实浏览器中验证；精简样例不能代表所有实际页面变体。
