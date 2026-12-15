## BurnReel 0.6.2

Download **burnreel-0.6.2.html**, verify it against **SHA256SUMS.txt** and open it offline.

- When the same Codex response ID had different usage counts in one file, changing the row order could reverse the winner. BurnReel now flags the conflict and blocks both the verdict and recording the round. The first valid, nonzero count stays visible for inspection.
- Disputed input or cache read counts no longer trigger cache drop findings. Identical replays still count once and allow comparisons.

### 中文

1. 修复同一文件内同一个 Codex 响应 ID 的用量前后不一致时，调换行序就可能判出相反赢家的问题。现在会提示计数冲突，保留首条有效的非零用量供核对，暂不判胜，也不能记录本轮。
2. 输入或缓存读取有争议的调用不再触发缓存占比下降提示。用量完全相同的重复记录仍只计一次，可以正常比较。

下载 **burnreel-0.6.2.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
