# BurnReel

**Find the call that used the tokens.** Open a Codex or Claude Code session, inspect the largest requests and export a short Markdown report. All processing happens in the browser.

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

## Reading the evidence

- **One bar** represents an observed model usage record. A single human message can lead to many calls. A cumulative delta may cover several calls when observations are missing.
- **Codex** prefers `token_usage_record.payload.usage`, deduplicating by response ID when available. If both streams exist, the app lists ignored snapshots. Partial streams can understate usage. With only `event_msg.token_count` snapshots it skips unchanged totals, uses the last usage if present, and otherwise takes nonnegative deltas. An initial total alone is counted as one observation. A counter reset without last usage establishes a new baseline. Cache reads count inside input and reasoning inside output.
- **Conflicting Codex snapshots** show a warning. When cumulative input and output stay the same, a change in cache reads alone adds no call and leaves the baseline intact. If totals grow but the cache split is inconsistent, the app uses the last call if it fits both increases. Otherwise it counts the increases. If cache reads cannot be determined in this case, they default to zero and the call is excluded from cache drop comparisons.
- **Claude Code** groups assistant rows by message ID and request ID when available. Split rows with the same pair keep the greatest output count, using the latest row on ties. New input includes cache creation. Cache reads are added separately. Missing or changing IDs can prevent deduplication.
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
```

After downloading a release, compare its SHA-256 to the digest in the same release using `Get-FileHash` on Windows or `shasum -a 256` on macOS. See [release notes](docs/release.md) and the [MIT license](LICENSE).
