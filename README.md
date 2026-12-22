# BurnReel

**Which run used fewer tokens, finished sooner or needed less rework?** Compare two runs of a task, watch a growing file or inspect one Codex or Claude Code session. Processing happens locally in the browser.

[Try the interactive demo](https://maxi-maxima.github.io/burnreel/) · [Download the offline HTML](https://github.com/maxi-maxima/burnreel/releases/latest) · [简体中文](README.zh-CN.md)

![BurnReel example showing a peak, repeated waits and a fall in cache share](docs/preview.png)

## Try it in a minute

1. Start with the built-in example. Select **Repeated waits** to inspect calls 14 to 17. Click a bar or use the left and right arrow keys. Home and End jump to the first and last call.
2. Switch the chart to **Exclude reads**. Call 22 has more new input than the tallest bar in the full chart. Session totals, the inspector and findings always include cache reads. The chart rescales per page.
3. For your own data, download the HTML from [Releases](https://github.com/maxi-maxima/burnreel/releases/latest), open it offline and drop **one** uncompressed UTF-8 `.jsonl` file onto the page. Use **Clear file** to return to the example.
4. Review the source lines in your editor. Export a report if you want to share just the measurements.

| Tool | Default location under your home folder |
| --- | --- |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` |
| Claude Code | `~/.claude/projects/<project>/*.jsonl` |

The folders may be hidden. For a custom Codex home, look under its `sessions` directory. Limits are 64 MiB per file, 4 MiB per line and 50,000 calls per stream. For compressed files, decompress a local copy first. Some recent sessions may have no supported usage records.

## Compare the same task

The [paired trial card in Chinese](docs/paired-trial.md) includes a reusable task, independent acceptance tests and a three-round worksheet.

1. Start each run in a fresh session at the same revision. Keep the prompt, model, reasoning effort, permissions, input files and tests the same. Run one method at a time. Record elapsed seconds from start to the same acceptance point. Alternate the order across trials to reduce warm-cache effects.
2. Select **Compare**. Put the Aegis main session on the left and Superpowers on the right, or use A/B labels. Add only separate child sessions whose usage is absent from the parent. Up to eight files per side. Switching views clears the data.
3. Check both outputs against the same tests and quality bar. If you have review results, select **Add quality checks** and fill in both sides first. Confirm final acceptance and matching conditions. Compare total tokens, tokens excluding reads, time and wait counts separately. Percentages use the larger value as the baseline.

Compare checks both sides and recorded rounds for duplicate files. If you have two copies of a growing session, keep only the more complete one. Use **Replace main** to update the main file.

BurnReel treats two files as overlapping if they match from the start through the first counted call with a Codex response ID or Claude Code message ID. Without such a call it checks the entire file. Both checks ignore a UTF-8 BOM, line endings, blank lines and surrounding whitespace on each line. Check other overlaps manually, including files that share only a middle section or have edited opening lines.

The default clock spans the first and last usable time stamps in the main file, including breaks. Parallel child durations are never summed. Supply measured seconds on both sides when the clock is missing or inconsistent. Unconfirmed results, different providers, invalid rows, resets or counting conflicts prevent a winner. Missing calls, mixed models and omitted children may still bias totals. Labels are manual. The built-in comparison is synthetic. Reports contain fixed labels and aggregate measurements.

### Repeat a matched trial

Select **Record round** after checking both deliveries. This saves the pair in memory, resets the two inputs and updates medians and win rates. Keep the same task, provider, settings and side assignments for the whole series. An identical file cannot be counted twice. Use **Remove** to drop a mistaken pair. The example cannot enter a series.

Lower values win on usage, time, defects, rework and omissions within each pair. Each side's win rate is its wins divided by all eligible pairs including ties. Each median uses that side's observations, averaging the middle two for even counts. Only pairs where both sides passed final acceptance and any selected release checks count toward token and time comparisons. Measured seconds (up to three decimal places) and log spans use separate groups. Missing or mismatched clocks skip only the time comparison.

### Record delivery quality

Use a shared, numbered checklist and keep the first delivery for review. Supply observed counts manually. BurnReel cannot determine correctness from usage alone.

| Measure | What to count |
| --- | --- |
| First-delivery defects | Implemented behavior that fails the specification. Count each root cause once even if several tests fail. |
| Regressions (optional) | Of those defects, how many broke behavior that passed on the original version? Use identical compatibility checks before and after the change. |
| Rework rounds | Corrected deliveries after review. Leave out failed tests during development. Include the work in both token and elapsed measurements. |
| Omission rate | Entirely missed first-delivery requirements divided by all requirements. Keep omissions separate from defects. |

Enter zero only after checking. Skip the optional section for unreviewed pairs. Mark **Failed final acceptance** on any side that still failed. Confirm matching conditions and record the pair to keep its quality measurements. Check final passes alongside the quality win rates. A delivery that was never corrected can still have zero rework.

Quality summaries use only pairs with complete quality checks. They show total defects, total rework and pooled omissions (sum missed ÷ sum required) alongside per-round medians. For example, missing 1 of 4 and 0 of 6 gives a pooled rate of 10% and a median rate of 12.5%.

Regression counts have their own denominator. Enter the counts for both sides, including zero if verified, or leave both blank. The summary uses only checked pairs. For instance, if two of three defects break existing behavior, enter 3 defects and 2 regressions. A failure already present in the baseline does not count as a regression.

### Check release readiness

Agree on the packaging command, output paths, entry points and module dependency rules before starting. Under quality checks, select **Check release readiness** and enter both first-build results for each side. BurnReel summarizes your evidence. It never scans source code or publishes a build.

Direct release requires acceptance, both checks and zero defects, omissions and revisions. After rework, include all attempts in usage and measured time. Repeat both checks and enter their combined result. A successful retest and final acceptance restore eligibility without changing the first result. If either side remains blocked, the round counts only toward quality. Rates use pairs with release checks. A sole direct release wins the round on this measure. Otherwise it is a tie.

Select **Export trials** before clearing, changing views or closing the tab. The report includes recorded rounds only. No files, hashes, timestamps or session text are exported.

## Live watch and next steps

Select **Live watch** and choose a growing JSONL file. The first read establishes a baseline. Keep the tab open. A compatible browser checks file size and modification time about every three seconds and rereads changed files locally. A background tab can be throttled. Use **Select / refresh manually** on the same file where automatic access is unavailable. Stop and clear before changing sessions. Shrinkage, permission loss or stream changes stop tracking. No service runs after closing the page.

The last six in-page alerts cover new wait runs, sharp cache drops, crossing an optional total token limit and calls of at least 4,096 tokens and twice the median of the previous three to five calls. A partially written row can temporarily appear invalid. Use the next steps to inspect the underlying lines, try one change and rerun the same tests. Alert counts are observations, not guaranteed savings.

## Reading the evidence

- **One bar** represents an observed model usage record. A single human message can lead to many calls. A cumulative delta may cover several calls when observations are missing.
- **Codex** prefers `token_usage_record.payload.usage`, deduplicating by response ID when available. If both streams exist, the app lists ignored snapshots. Partial streams can understate usage. With only `event_msg.token_count` snapshots it skips unchanged totals, uses the last usage if present, and otherwise takes nonnegative deltas. An initial total alone is counted as one observation. A counter reset without last usage establishes a new baseline. Cache reads count inside input and reasoning inside output.
- **Codex response IDs** must be nonblank to identify a replay. If the ID is missing, empty or contains only whitespace, each valid, nonzero usage record counts separately. For an exact ID match within one file, BurnReel keeps the first valid, nonzero usage. If a later valid, nonzero record disagrees on input, cache reads or output, BurnReel flags a conflict and blocks the verdict and round recording. A call with disputed input or cache reads is excluded from cache drop checks.
- **Conflicting Codex snapshots** show a warning. When cumulative input and output stay the same, a change in cache reads alone adds no call and leaves the baseline intact. If totals grow but the cache split is inconsistent, the app uses the last call if it fits both increases. Otherwise it counts the increases. If cache reads cannot be determined in this case, they default to zero and the call is excluded from cache drop comparisons.
- **Claude Code** groups reply fragments by message ID. With at most one distinct request ID, fragments with and without it count together. BurnReel combines tool evidence and keeps the usage with the greatest output, taking the latest row on ties. New input includes cache creation. Cache reads count separately.
- **Multiple request IDs for one message** stay separate. If any contributing fragment also lacks a request ID, its group stays separate too. The total may be high, so BurnReel flags a conflict and blocks the verdict and round recording. Without a nonblank message ID, each usage row counts separately.
- **Total** is new input + cache reads + output. Missing cache counters default to zero. Counts cannot predict a subscription limit or bill. Empty usage is ignored. A last count larger than a known increase falls back to the increase. If an initial total cannot accommodate earlier last-only rows plus its own last count, the ambiguous call is skipped. Conflicts, invalid data and resets can make results incomplete.
- **Repeated waits** require three or more consecutive observed calls with wait-only tool evidence, such as `wait_agent` or an empty `write_stdin` poll. Codex tools are associated by log order. A long-running command may legitimately need repeated waits.
- **Cache share fell** compares adjacent inputs of at least 4,096 tokens, within a factor of two. The cache-read share must fall from at least 75% to at most 25%. Inspect the prompt prefix, model and expiry before drawing conclusions.

## Privacy and feedback

No accounts, API keys, telemetry, local storage or network calls from the analyzer. The hosted demo still requires a normal page request to GitHub Pages. The standalone file works disconnected. A disposable worker reads the chosen file, then returns counters and fixed categories. Reports omit filenames, text, commands, tool names supplied by the log and identifiers. Counts and line numbers can still reveal workload patterns. Inspect your report before sharing it.

[Report a problem](https://github.com/maxi-maxima/burnreel/issues/new) with the app version, browser, provider and a **synthetic** reproduction. Please never attach a real session or credentials.

## Build and verify

Use Node.js 22+ without installing packages. Run `npm run check` to test and build `dist/index.html`, a versioned copy and `dist/SHA256SUMS.txt`. To refresh the hosted copy, run `npm run site`. CI checks byte parity. The optional browser suite needs Python, Playwright and its Chromium browser.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
python tests/workflows.py
python tests/rounds.py
python tests/quality.py
```

After downloading a release, compare its SHA-256 to the digest in the same release using `Get-FileHash` on Windows or `shasum -a 256` on macOS. See [release notes](docs/release.md) and the [MIT license](LICENSE).
