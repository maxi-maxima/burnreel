## BurnReel 0.1.1

Download **burnreel-0.1.1.html** and open it offline. Check the file against **SHA256SUMS.txt**.

Fixed a counting error in Codex snapshots. Changing only the cache breakdown could count a call twice or hide the next increase. In a synthetic example, the page and Markdown report now show **143 tokens** instead of 253.

When the cache breakdown conflicts with growing totals, BurnReel flags the conflict. If it cannot determine cache reads, it counts them as zero and skips the cache drop warning for that comparison.

### 中文

修复了 Codex 快照统计错误。以前仅缓存明细变化就可能重复计算一次调用，或漏掉下一次增长。用同一组合成数据验证，页面和 Markdown 报告都从 253 修正为 **143 个 Token**。

如果累计用量增长但缓存明细对不上，页面会提示计数冲突。无法确定缓存读取量时，按零计入，并跳过这次缓存占比下降判断。

下载 **burnreel-0.1.1.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。请勿分享真实会话。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
