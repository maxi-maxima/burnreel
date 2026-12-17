## BurnReel 0.6.4

Download **burnreel-0.6.4.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Compare now catches older and newer copies of a growing session when they match from the start through the first counted call with a Codex response ID or Claude Code message ID. Counting both copies could reverse the result.
- Use **Replace main** to load the newer main file. Without an identified call, BurnReel still compares entire files. Check other partial overlaps manually.

### 中文

1. 修复新旧副本重复计入、可能颠倒比较结果的问题。从开头到第一条带有 Codex 响应 ID 或 Claude Code 消息 ID 且已计入用量的记录，若两份文件逐行相同，比较页会拒绝重复导入。
2. 更新主文件请点“更换主会话”。没有这类带 ID 的记录时仍比对整份文件，其他部分重叠的情况请手动核对。

下载 **burnreel-0.6.4.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
