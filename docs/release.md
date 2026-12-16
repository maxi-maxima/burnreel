## BurnReel 0.6.3

Download **burnreel-0.6.3.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Live watch now removes a cache drop alert if a later Codex record disputes the input or cache counts behind it. Unrelated alerts stay visible.
- When Claude Code adds details to an earlier call, live watch updates wait ranges and token counts. It removes alerts for repeated waits, spikes and token limits that no longer apply.

### 中文

1. 后续 Codex 记录与先前的输入量或缓存读取量冲突时，实时提醒会撤掉受影响的“缓存占比下降”，保留其他有效提醒。
2. Claude Code 补充早先调用的细节后，实时提醒会更新连续等待的范围和用量。若记录已不满足连续等待、用量突增或达到提醒值的条件，对应提醒会消失。

下载 **burnreel-0.6.3.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
