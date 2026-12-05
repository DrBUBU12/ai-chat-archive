# 抓取、排查与站点适配

[English](ADAPTERS.md) | 中文

## 自动归档

六个聊天站点均支持 DOM 抓取，原有四站还使用网络路径；后台统一归一化并写入 IndexedDB：

1. `capture-main.js` 观察网页原本发起的 fetch/XHR JSON 响应，`shared/payload.js` 从中识别消息数组。不会额外请求站点接口，也不读取 cookie。该路径不解析 SSE。
2. `dom-adapters.js` 按站点的消息容器提取角色和正文，`content-script.js` 监听页面变化，文字稳定约 1.2 秒后自动保存。流式生成可能暂存中间版本，后续使用稳定消息 ID 覆盖同一条回答。

第二条路径也用于侧边栏的「保存本页对话」。找不到消息容器时返回空结果，不会猜测侧栏、导航或输入框里的文本。

| 站点 | 当前 DOM 识别依据 |
|---|---|
| ChatGPT `chatgpt.com` | `[data-message-author-role]` 中的 `.whitespace-pre-wrap` / `.markdown`；访客版使用 `[data-conversation-transcript] [data-message-role]` 及 `data-user-message-copy` / `data-assistant-markdown-root`，保留消息 ID 更新流式正文 |
| Gemini `gemini.google.com` | `user-query .query-text-line`、`model-response message-content .markdown`；排除朗读重复标签、思考区及操作控件 |
| DeepSeek | `.ds-message` 中的 `.ds-collapsible-text`（用户）及 `.ds-assistant-message-main-content`（回答）；排除思考区，使用虚拟列表消息 key 保持位置 |
| 千问 `www.qianwen.com` | `.question-text-card`、`.answer-common-card .qk-markdown`，角色来自容器，消息 ID 来自问答包装节点 |
| Kimi | `.chat-content-item` 中的 `.user-content` 与 `.segment-assistant .markdown`；排除思考段 |
| 豆包 | `[data-testid="message_content"]` 内的 `message_text_content`，从 `data-message-role` 读角色；排除建议问题 |

网络抓取和自动 DOM 抓取都会检查「自动归档」开关。手动保存仍然可用。

后台按对话串行处理抓取；消息 ID 和别名用于更新同一轮，位置、角色及正文用于合并两种来源的相同消息。相同正文在不同轮次出现时保留各轮。保留消息数设置在后续抓取时生效，删除最旧位置的超额消息。

## Google AI 概览与 AI Mode

`google-ai.js` 只在点击「存入档案」后保存，不自动归档搜索。

- 优先使用选中的文字。
- 未选文字时，`dom-adapters.js` 从 AI Overview / AI 概览标题定位其局部区块，优先使用 Google 的 `data-aioc` 边界。
- 找不到 AI 区块时提示用户展开回答或选中文字；不会保存整页普通搜索结果。
- 同一搜索词重复保存会更新该条记录。

AI Mode 有独立的平台筛选，采集 `aim-mars-turn-root` 中的提问标题和回答正文，排除来源侧栏、隐藏反馈及操作控件，一次保存当前已渲染的全部轮次。使用 URL 的 `mtid` 区分线程，追问及刷新后保持同一档案；缺少该参数时以首个问题作为兜底标识。重复保存会更新该线程。侧边栏也支持手动保存。

## 站点改版时

1. 打开一条不含敏感信息的测试对话，发送两轮普通文本。
2. 在管理页检查正文、角色、消息数；刷新网页后再次检查，重复手动保存不应新增重复消息。
3. 在开发者工具中检查消息 DOM，更新 `dom-adapters.js` 的对应选择器。不要恢复按布局或文本长度猜测消息的逻辑。
4. 如果是 JSON 网络路径失效，检查响应中消息数组的字段，更新 `shared/payload.js` 和 `shared/normalize.js`，用脱敏样例补回归测试。
5. 执行 `npm ci`、`npm test`，在 `chrome://extensions` 重新加载插件，再刷新对应网页验证。仅重载扩展不会更新已打开页面的旧脚本。

新增域名时同步更新 `manifest.json` 的权限和 matches、`shared/constants.js` 的 hosts、`content-script.js` 的域名映射。

## 限制与验收依据

DOM 路径只能读取网站已渲染的消息。超长对话可能虚拟化、折叠或按需加载；应滚动加载需要保留的部分，不能把短对话测试理解为完整历史回填保证。附件、图片及音视频原始内容不属于本轮普通文本验收范围。

国内千问、Kimi、豆包及 DeepSeek 的本轮结果记录在本地测试归档中（不入库）。保留的旧域名（如 `chat.qwen.ai`、`tongyi.aliyun.com`、`kimi.moonshot.cn`）没有在此次测试中逐一验证。

ChatGPT 访客对话刷新后可能从网站消失，已存入本地档案的文本仍然保留。本轮未实测登录态 ChatGPT 历史会话。
