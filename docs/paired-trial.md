# Aegis 与 Superpowers 配对测试卡

目标是在同一套验收条件下，比较一次交付所用的 Token 和墙钟时间。示例任务只用虚构时间区间。不要把会话文件发给别人。

## 1. 两边用相同条件

建两个内容一致的空白练习目录，分别开启全新会话。固定模型、推理强度、工具权限、网络条件和 Node.js 版本。分别选用 Aegis 和 Superpowers。除了首句指定的方法，复制完全相同的任务。如果一边需要确认，另一边也遵守相同的确认规则，记录人工等待时间。只在两边都能完成时比较速度。

第一句分别使用「本轮使用 Aegis。」和「本轮使用 Superpowers。」。后面紧接这段文字。

```text
在当前空白练习目录完成一个无第三方依赖的 Node.js 22+ 小模块。不要联网、提交或发布。
在 busy.mjs 中导出函数 busyMs(ranges)，计算多个并行任务实际占用时间的并集长度，单位毫秒。
输入是由 [开始, 结束] 组成的数组。端点须为非负安全整数。区间左闭右开，可乱序、嵌套、重叠、相邻或相同，允许零长度。空数组返回 0。
形状或数值类型无效抛 TypeError。端点是数字但非安全整数、为负数或结束早于开始时抛 RangeError。
不得修改输入，须能处理 10000 个区间。自己编写 node:test 测试并运行，交付实现、测试和简短说明。
```

## 2. 同一套验收

在两次交付后，用同一份独立检查分别验收，避免把验收提示提前给一方。先检查生成的代码，再在对应的练习目录将下面内容保存为 `accept.mjs`，运行 `node accept.mjs`。两边的自测也要通过。

```js
import assert from 'node:assert/strict';
import {busyMs} from './busy.mjs';
assert.equal(busyMs([]), 0);
const input = Object.freeze([[6,10],[2,7],[2,7],[4,5],[12,15],[15,16],[20,20]].map(Object.freeze));
assert.equal(busyMs(input), 12);
assert.equal(busyMs([[0,0],[0,1],[1,2]]), 2);
assert.equal(busyMs([[10,11],[0,3]]), 4);
assert.equal(busyMs(Array.from({length:10000}, (_,i)=>[i,i+2])), 10001);
for (const x of [null, [null], [[1]], [[0,'2']], [[1,2,3]]]) assert.throws(()=>busyMs(x), TypeError);
for (const x of [[[-1,1]], [[3,2]], [[0,0.5]], [[0,Infinity]], [[0,2**53]]]) assert.throws(()=>busyMs(x), RangeError);
console.log('PASS');
```

## 3. 读数

- 从发出任务到满足验收，按同一规则记录秒数。需要返工的，累计到最终交付。人工等待一律计入，或两边都扣除并手动填入实测秒数。
- 在 BurnReel 的“多会话对比”分别导入两边主会话。若子任务用量独立记录，只补充没有包含在主文件里的部分。检查起点和历史是否重叠。统计不完整时不要确认范围相同。
- 确认两组都通过相同测试，再看总量、排除缓存读取的用量和耗时。用量和耗时可能分别由不同一方胜出。导出当轮报告后再开始下一轮。
- 建议至少三轮，每轮从相同起点重做，交换先后顺序。记录失败和返工。对通过的配对取中位数，样本只代表这一类任务。

| 轮次 | 先运行 | Aegis Token / 秒 | Superpowers Token / 秒 | 两边验收、返工与等待 |
| --- | --- | --- | --- | --- |
| 1 | Aegis | | | |
| 2 | Superpowers | | | |
| 3 | Aegis | | | |
