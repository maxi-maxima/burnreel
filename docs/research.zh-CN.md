# AI 开发工具趋势与 BurnReel 的选题依据

调研日期为 2026 年 12 月 12 日。结论是优先解决开发者在长会话结束后追查用量的问题，先做一个能用本地日志复查、也能拿给维护者看结果的小工具。

## 需求从哪里来

[Stack Overflow 2026 开发者调查](https://survey.stackoverflow.co/2026/ai)中，使用 AI 的场景里，编程助手和智能体占 66%，通用聊天机器人占 63%。这些比例描述调查样本中的使用场景，不能直接推算工具用户数。

[Codex 的后台轮询反馈](https://github.com/openai/codex/issues/13733)和[长任务等待反馈](https://github.com/openai/codex/issues/38495)里，有开发者反映检查长任务进度时出现大量重复调用。[Claude Code 用户](https://github.com/anthropics/claude-code/issues/16856)也报告升级后用量增长。这些是用户报告，原因需逐个核查。[ccusage 的重复快照问题](https://github.com/ccusage/ccusage/issues/884)说明统计工具自己也可能重复计数。

## 三个方向的对比

抽样查看近期 GitHub 新项目，再和成熟同类项目对照。星数是调研时的公开快照，链接中的数字会变化。这组样本只用于判断开发者关注点，不能推断活跃人数或付费意愿。

| 方向 | 观察样本 | 用户想完成的事 | 首版取舍 |
| --- | --- | --- | --- |
| AI 视频拆解 | [rea-video](https://github.com/JuneYaooo/rea-video)，18,396 星，10 月 29 日创建 | 拆分镜头并理解制作方式 | 需要处理大文件、视频模型和素材授权，验证成本较高 |
| 长任务自动跟进 | [agent-autoloop](https://github.com/KKKKhazix/agent-autoloop)，7,363 星，11 月 3 日创建 | 让任务能持续执行，减少人工盯守 | 需要常驻进程和工具权限，误操作会干扰正在运行的工作 |
| 编程智能体用量管理 | [TokenEconomizer](https://github.com/microsoft/TokenEconomizer)，8,911 星，10 月 13 日创建。[CodeBurn](https://github.com/getagentseal/codeburn)，12,084 星 | 找到用量增长位置，判断是不是上下文、缓存或等待导致 | 仅凭已有日志就能验证统计，适合先发布离线版 |

## 为什么先做单会话分析

CodeBurn 已覆盖多个工具、成本统计和任务追踪。BurnReel 选择更窄的切入点。收到异常用量反馈时，使用者能否在一分钟内定位到值得检查的几行记录，并给出一份不含原文的摘要？为降低首次使用门槛，浏览器直接打开一个 HTML 即可操作。无需先安装命令行工具或修改工作流。

首版按 [Codex 用量结构](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs)、[会话记录结构](https://github.com/openai/codex/blob/main/codex-rs/history/src/rollout_payload.rs)与 [Claude Code 用量适配示例](https://github.com/ccusage/ccusage/blob/main/rust/adapters/claude/src/usage_wire.rs)核对字段。旧记录可能缺失身份标识或累计基线。界面显示可查证的行号、重复记录与计数变化。每次等待都可能有合理原因，不能把等待区间的全部用量当成可节省部分。

## 发布后的验证

1. 每天查看公开问题、构建状态、站点可用性、各版本 HTML 下载量变化和上游格式变化。站点不植入分析脚本。下载次数可能包含重复下载，无法表示独立用户或留存。
2. 先修会让结果算错或泄露内容的问题，再解决用户打不开文件、找不到对应行的情况。用人工构造的最小样本重现问题。
3. 收到多份可复现的跨会话对比需求后，再评估离线对比功能。只有真实反馈支持时才扩展更多日志格式。后续持续使用导出隐私检查、万次调用样本和手机布局作为回归测试。
