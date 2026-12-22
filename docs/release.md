## BurnReel 0.6.8

Download **burnreel-0.6.8.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Fixed undercounting when multiple Codex usage records have response IDs made up of spaces, tabs or other whitespace. Two 100-token calls now total 200 tokens. This can change which run wins a comparison or when a live alert appears.
- If you compared files with blank IDs, reopen them and export fresh reports. Nonblank IDs still require an exact match to count as a replay.

### 中文

1. 修复 Codex 响应 ID 只有空格、制表符等空白字符时的漏计。两次各 100 Token 的调用现在合计 200 Token。这会影响用量对比和实时提醒。
2. 如果之前对比过含这类空白 ID 的文件，请重新导入并导出报告。有内容的 ID 仍按原值完全匹配去重。

下载 **burnreel-0.6.8.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
