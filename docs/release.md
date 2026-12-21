## BurnReel 0.6.7

Download **burnreel-0.6.7.html**, verify it against **SHA256SUMS.txt** and open it offline.

- Fixed duplicate Live watch alerts when a late Claude Code request splits a previously grouped reply. A change in call number alone no longer triggers another usage spike, repeated wait or cache drop alert.
- Existing alerts follow the updated call numbers. New events still trigger alerts, and ambiguous counts still show a conflict warning.

### 中文

1. 修复实时跟踪中的重复提醒。Claude Code 后续写入的请求信息可能让一条回复拆成多次调用。已有的用量突增、连续等待或缓存占比下降，不会再因为调用编号改变而重复提醒。
2. 页面上已有的提醒会跟随新的调用编号。新事件仍会触发提醒，用量归属有歧义时仍会提示计数冲突。

下载 **burnreel-0.6.7.html**，对照 **SHA256SUMS.txt** 校验后即可离线打开。

[Try the demo · 在线示例](https://maxi-maxima.github.io/burnreel/) · [中文说明](https://github.com/maxi-maxima/burnreel/blob/main/README.zh-CN.md)
