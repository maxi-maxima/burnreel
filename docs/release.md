## BurnReel 0.6.6

Download **burnreel-0.6.6.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Fixed double counting when only some fragments of a Claude Code reply include its request ID. With one request ID for the message, BurnReel now counts the reply once and combines tool evidence from all fragments.
- If a message has several request IDs and a fragment with no request ID, BurnReel keeps the groups separate. The total may be high, so a conflict warning blocks the verdict and round recording.

### 中文

1. 修复 Claude Code 拆分回复重复计数。同一消息只有一个请求 ID 时，即使部分片段缺少该 ID，也只计一次用量，并合并各段的工具信息。
2. 同一消息有多个不同请求 ID，另有片段缺少请求 ID 时，程序会分开统计。此时总量可能偏高，页面会提示计数冲突，暂停判胜和记录本轮。

下载 **burnreel-0.6.6.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
