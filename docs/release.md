## BurnReel 0.6.1

Download **burnreel-0.6.1.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Changing line endings could make a copy of a session count twice and reverse the result. Compare now rejects copies that differ only in line endings, a UTF-8 BOM, blank lines or whitespace around each line.
- This check covers child files, both sides and recorded rounds. A rejected import leaves the previous measurements intact. Check partial overlaps manually.

### 中文

1. 修复同一份会话换行格式改变后可能重复计入、导致胜负判反的问题。仅换行格式、UTF-8 BOM、空行或行首尾空白不同的副本都会被拦截。
2. 去重覆盖子会话、左右两组和已记录轮次。重复导入被拒绝后，原有数据仍会保留。只重叠部分记录的文件仍需手动核对。

下载 **burnreel-0.6.1.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
