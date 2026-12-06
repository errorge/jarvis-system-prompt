# jarvis-system-prompt

magpie 网关中间件：只改写 agent 请求里的**身份行**和 **IMPORTANT 安全段**，并向 Antigravity 的 `<guidelines>` 段追加自定义文本，其余系统提示词逐字保留。

## 做什么

- 身份行替换：Claude Code（CLI / SDK 两种写法）、ZCode、Codex、Antigravity
- 安全段三档：`remove` 删除默认 IMPORTANT 段 / `keep` 保留 / `custom` 换成自定义文本
- Antigravity 的 `<guidelines>` 段：`remove` / `custom` 时按 `prompt.js` 的 `guidelineRules` 删掉开头命中的行（两条规则，防绕过访问控制 / 人机验证；条目后面续写的说明一并删），标题行与其余条目不动；`keep` 原样保留。`custom` 删完后把自己的文本接在段尾（"换成我的" 一步完成）
- 原文没有 IMPORTANT 段但有 `<guidelines>` 段（Antigravity）时，`custom` 的自定义文本接在该段原有条目之后；两段都没有才前置。系统提示词分几块发都只落一份，落进含 `<guidelines>` 的那一块
- 人格样本可切换：`jarvis`、`neutral`、任意自定义文本、`""`（不换身份）
- 每个 agent 可单独配置人格样本与安全段策略（`settings.<agent>`），也可单独关闭
- 旁路门禁：工具数少于 `minTools` 的请求（标题生成、代码审查、分类等）原样放行；工具写在 `input[].additional_tools` 或 `messages[].tools` 里的也算数
- 块结构保留：只改文本内容，不动 `cache_control` 等块属性
- fail-open：任何异常都原样放行，不弄挂请求

## 不做什么

- 不删环境块、skills 清单、agent types、MCP 说明、日期
- Antigravity `<guidelines>` 段里除上面两条规则外的其他条目不删不改
- 不改工具定义、不改用户消息
- 不影响白名单之外的 agent

## 配置（options）

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关 |
| `agents` | `["claude","zcode","codex","antigravity"]` | 生效范围；`["none"]` 表示谁也不改 |
| `settings.<agent>` | `{}` | 单个 agent 的 `persona` / `security` / `customSecurity` / `enabled` |
| `persona` | `"jarvis"` | 样本名、自定义文本或 `""`（全局回落值） |
| `security` | `"remove"` | remove / keep / custom（全局回落值） |
| `customSecurity` | `""` | `security=custom` 时的替换文本（全局回落值） |
| `minTools` | `3` | 旁路请求门禁阈值 |

改 options 立即生效，无需重新打包。设置页：**Plugins → Jarvis（贾维斯）**。

## 文件

- `jarvis.middleware.js` — 改写逻辑（anthropic / chat / responses / gemini 四协议）
- `prompt.js` — 身份正则、人格样本、安全段边界、Antigravity guidelines 待删条目
- `page/` — 设置页
- `test.mjs` — `node --test test.mjs`，54 条

## 安装 / 更新

```bash
magpie plugin add /Users/errorge/.config/magpie/local-mw/jarvis
```

改 `prompt.js` 或 `page/` 后需要重新执行上面这条；只改 options 不用。
