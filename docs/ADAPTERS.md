# 抓取是怎么工作的，坏了怎么修

这套扩展没有内置任何站点的硬编码接口路径，原因很实际：这些站点的私有接口会随时改，写死之后一次改版就全废。所以走的是「通用的三层」：

## 三层抓取

```
第 1 层  网络钩子（capture-main.js，MAIN world）
         包装 window.fetch 和 XMLHttpRequest，克隆响应体，凡是 JSON 里出现
         role / content / messages / chat_messages 字段的，转交给后台。

第 2 层  通用嗅探（shared/payload.js）
         在任意 JSON 里递归找「看起来像消息列表」的数组：
         每一项同时有 role 类字段（role/sender/author/is_user…）
         和 content 类字段（content/text/message/parts…），
         且这种项占比 ≥ 70%、数量 ≥ 2。
         找到最长的那一组，再交给 shared/normalize.js 做角色映射和内容抽取。

第 3 层  DOM 兜底（content-script.js，侧边栏「保存本页对话」）
         在页面上找「子节点大多是长文本」的容器，逐条读 innerText，
         靠 class/aria 里的 user / assistant 线索判断角色，判断不出来就按奇偶交替。
```

前两层覆盖日常使用，第三层是安全网。

## 校验是否在工作

1. 打开任一支持的对话页面，聊一两句
2. 打开侧边栏，看「共 N 个对话」是否增加，或点「全页」看列表
3. 如果没增加：
   - 先点侧边栏「保存本页对话」——能存进去说明只是网络层没命中
   - 还是不行说明 DOM 结构也变了，需要调选择器

## 站点改版后的修复顺序

1. **先看抓到的数据结构**。在对话页面按 F12 → Network，找一个返回对话历史的 XHR（一般在打开某个对话时触发），把响应 JSON 存下来。
2. **判断是否被嗅探器漏掉**。看看消息数组里每项的字段名，如果角色字段不叫 `role/sender/author/from/is_user`，或内容字段不叫 `content/text/message/parts/answer`，就把它加到 `src/shared/payload.js` 顶部的 `ROLE_KEYS` / `CONTENT_KEYS`。
3. **判断角色名是否没被映射**。如果角色值是 `USER` / `BOT` 之外的写法（比如 `client`、`gpt`），加到 `src/shared/normalize.js` 的 `USER_ROLES` / `ASSISTANT_ROLES`。
4. **内容抽不出来**。如果正文在 `content` 之外的结构里（比如 `blocks[].text`），在 `extractContent` 的 `CONTENT_KEYS` 里补键名。
5. **改完先跑测试**：`npm test`，再在 `tests/` 里补一条用真实响应的用例。

## 已知的脆弱点

| 点 | 风险 | 影响 |
|---|---|---|
| 流式响应（SSE） | 钩子只解析 JSON，不解析 `text/event-stream` | 不影响，历史接口一般是独立 JSON |
| 角色交替兜底 | 页面 DOM 没有角色线索时按奇偶猜 | 可能把 AI 的话标成「我」，只影响显示 |
| URL 作为对话身份 | 站点如果不在 URL 里带会话 id | 不同对话可能共用 `/`，此时用首条消息参与哈希 |
| Google AI 的 DOM | Google 的 AI 区块结构常年变 | 「存入档案」可能抓到整页文本而不是 AI 回答，可在点击前先手动选中要保存的部分 |

## 加一个新站点

1. `manifest.json` 的 `host_permissions`、两个 `content_scripts.matches` 里加域名
2. `src/shared/constants.js` 的 `PLATFORMS` 加一条
3. `src/content/content-script.js` 的 `HOST_PLATFORM` 加域名映射
4. 跑 `npm test`，然后在线上页面用「保存本页对话」验证 DOM 兜底
