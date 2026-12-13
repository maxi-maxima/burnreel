# Compare a task, watch a run and act on evidence

## Intent

Someone doing the same task with Aegis and Superpowers wants to know which accepted result took fewer tokens and which took less time. Keep single-session inspection, zero telemetry and bilingual offline HTML. Only user-selected local files are in scope. No directory scan, background service, AI calls, storage or automatic skill detection. No claims about bills, correctness, or winners outside the selected pair.

## Approaches

Two ungrouped files are simple but can hide subagent work. A local service could discover child sessions but requires installing software and grants broader access. Use two explicit run groups with manual coverage confirmation. Each has one primary and optional separate, non-overlapping child files. This lets the user count extra work while retaining a single offline file. Time and quality need separate evidence.

## Compare first

Keep the inspector. A Compare view shows side A (Aegis) and B (Superpowers) with separate primary pickers, optional child file selection, per-side acceptance and optional elapsed seconds. Also allow generic A/B labels. A clearly labeled synthetic example is separate from user imports. Never mix a demo and an import. Show per-side total, input excluding reads, reads, output, calls, total excluding reads, wait-only calls, elapsed and source coverage. Offer a local Markdown comparison with these same numbers, caveats and fixed labels. Use fixed filenames. Switching language preserves the measurements. Clear releases all files, workers, references, confirmations and results.

Use disposable workers, serial imports within each group, maximum eight files per side including the primary. Retain the existing 64 MiB, 4 MiB per line and 50,000 calls per stream limits. No names, text, raw IDs, paths, dates or free-form strings from input may reach the view or a report. Reject repeated identical file bytes within or across groups using transient local comparison. The user must check for partial overlap, omitted agents and same model, starting state, task and settings. Require matching provider and explicit acceptance on both sides plus this confirmation before drawing conclusions. Block if active data is invalid, reset or conflicted. Changing inputs clears attestation. Show how much lower relative to the larger observation, ties, and trade-offs between time and tokens separately. One matched pair is not a benchmark of the tools.

Elapsed is the span of chronological top-level ISO time stamps from the primary, including waiting. With fewer than two reliable bounds, reversal or zero duration, show unknown. Allow overriding with measured wall seconds on each side. Never sum parallel elapsed times. Use the same timing basis on both sides before ranking speed. Include child tokens only once per selected file. The analyst supplies independent, disjoint sessions. Keep the raw single-session parser accounting contract.

## Watch and advice

Opt-in, read-only watch of one selected JSONL through the browser file picker. Check size and modification time about every three seconds while open, reparse changed files with a disposable worker. Establish a baseline without alerting on history. Surface new wait runs, cache drops and large calls in the page, optionally an overall token limit. Alert at the start of a wait run, avoid repeated notices for unchanged data. Keep a visible state and stop control. Replace, stop, mode change or clear cancels pending reads and timers. Handle partial writes, permission failures, truncation, empty logs and unsupported browsers explicitly. Provide a manual reselect path. Do not ask for notification permissions or write to selected files.

Explain actions in the inspector, watch alerts and offline report using measured counts and fixed local rules. Three consecutive waits, existing cache-share thresholds and a call at least twice the median of its last five calls (at least three available, at least 4096 tokens) are leads to investigate. No savings guarantees.

## Evidence

Synthetic fixtures only. Check both languages, keyboard and narrow screens, live changes and cancellation, no non-document requests, safe exports and exact distribution parity. Keep one build, one reviewed release and a reversible change set. Implementation details including layout, internal data structure and test harness are left to the builder.
