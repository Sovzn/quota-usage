# 额度与用量 / Quota and usage

左侧栏底部（设置上方）多一个「剩余额度」入口；点开显示余额明细和上次对话的用量。

A sidebar-foot entry above **Settings** shows the remaining DeepSeek balance; clicking it opens the balance breakdown and the previous conversation's usage.

## 显示什么 / What it shows

- **剩余额度**：DeepSeek 账户的充值余额 + 赠送余额；账户未登录时改用本机配置的 DeepSeek API Key 查询余额。
- **上次对话**：最近一次对话（当前打开的会话除外）的 token 消耗——输入、缓存命中、缓存写入、输出——以及按 DeepSeek 官方刊例估算的消费金额。会话标题、「N 轮」和所用模型一并显示。
- 30 秒自动刷新；打开面板、切回窗口时立即刷新。
- **Remaining balance** from the signed-in DeepSeek account, or from the profile's DeepSeek API key when no account is signed in.
- **Last conversation**: token usage (input, cache hit, cache write, output) and an estimated cost. Refreshes every 20 seconds and when the panel opens or the window regains focus.

## 数据来源 / Data sources

| 数据 | 来源 |
| --- | --- |
| 账户余额 | profile 内的 `deepseekAccount` 服务（已登录账号） |
| API Key 余额 | `https://api.deepseek.com/user/balance`，凭据引用 `DEEPSEEK_API_KEY` |
| 对话用量 | 本地会话记录里的 `usage` 计数（输入、缓存、输出），不解析正文 |
| 对话标题 | DSH 侧栏的会话标题（`displayTitle`）；拿不到时用工作目录名 |
| 价格 | DeepSeek 官方刊例（2026-12）：deepseek-flash 输入 ¥1/M（缓存命中 ¥0.02/M）、输出 ¥4/M；deepseek-v4-pro 输入 ¥4.5/M（缓存命中 ¥0.15/M）、输出 ¥13.5/M。高峰时段（UTC 周一至周五 01:00–04:00、06:00–10:00）翻倍。 |

金额是估算值：不含搜索、文件解析等附加费用，也不考虑中国法定节假日的空闲时段。以 DeepSeek 账单为准。

Costs are estimates. Search, file parsing and OCR fees are excluded, and Chinese public holidays are not treated as off-peak. The DeepSeek bill is authoritative.

## 隐私 / Privacy

余额和用量都在本机读取、计算：余额来自已登录账号或本机凭据（用 API Key 时会向 `api.deepseek.com` 查询余额），用量只取会话记录里的 token 数字，不解析、不显示、不上传聊天正文。面板使用同源接口，由 DSH 的连接鉴权拦截，不对局域网开放。

Balance and usage are read and computed locally: the balance comes from the signed-in account or the local API-key credential (a key-backed balance read queries `api.deepseek.com`), and usage is read only from the token counters in the session log — chat content is never parsed, displayed, or uploaded. The panel uses a same-origin route fenced by DSH's connection authentication.

## 关闭 / Turn it off

**设置 → 插件** 里停用「额度与用量」即可移除入口并停止所有读取。

Disable **Quota and usage** in **Settings → Plugins** to remove the entry and stop all reads.
