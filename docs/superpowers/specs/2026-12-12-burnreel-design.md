# BurnReel · design, 2026-12-12

## The job

Help a developer investigate a suspiciously large AI coding session in under a minute. A user can open one file locally, see the biggest calls, find repeated polling and separate cache reads from new input. They can attach a short, content-free summary to a bug report without uploading a transcript. A new project cannot inherit the popularity of its category. The first adoption signals will be release downloads and useful feedback, with no in-app tracking.

## Approaches

- A general spending dashboard across agents has demonstrated demand. It needs installation, ongoing price updates and a decision about how to represent subscriptions.
- A live loop guard can stop runaway tasks. That requires access to tools and could interrupt real work.
- **Chosen for this build** — offline, post-session inspection. A static bilingual app can work without an account, API calls, price guesses or hooks. It trades live intervention for easy sharing, a small trust boundary and easy distribution. This is a product choice made for this release.

## Interaction

The first screen shows a clearly marked synthetic example. An open-file action and drag and drop accept one UTF-8 uncompressed JSONL transcript. Provide local file location guidance. A strip of stacked bars shows usage by model call. Selecting a bar, moving with keyboard controls or selecting a finding reveals the corresponding call, source line, breakdown, and a practical check. Include a chart mode without cache reads so an apparent spike can be checked. Mark the largest call, runs of at least three wait-only calls, and a sharp drop in cache share on comparable large requests. Label observations as evidence to investigate. No savings or billing claims.

Export a self-contained Markdown summary built only from counts, call numbers, category labels, source line numbers and fixed recommendations. A clear/reset action must discard imported data. Handle empty, malformed, unsupported, mixed-provider and oversized files explicitly. The interface must work in English and Simplified Chinese on both desktop and phone. Keep small touch targets, focus, keyboard navigation, and color-independent labels in mind.

## Data and safety

- Codex rollout JSONL. Prefer deduplicated token_usage_record events by response ID when present. Otherwise use event_msg token_count snapshots, skip repeated cumulative totals, use last usage or derive monotonic deltas. Indicate partial data, format precedence, and resets. Codex cache reads are already in input, reasoning already in output. Count only confirmed wait function calls, including empty write_stdin. Tool grouping by nearby log order is indicative, not causal.
- Claude Code JSONL. Count assistant message.usage once per message/request identity, handle split records and tool_use. Include separate cache reads and creation writes in total input. Do not merge separate providers or files into one timeline.
- Prefer explicit unknowns to guesses. Ignore message bodies and never run transcript contents. Retain only numeric observations and allowlisted categories in the view. No original filename, absolute paths, IDs, prompts, model text, commands, dates, code or free-form tool names in exports. No telemetry, external assets, persistence or network requests by the app.
- Bound resource use with explicit file, line and record limits. Only synthetic data in demos, tests and public images. Engineering choice after design review: target 10,000 responses in a 10 MiB synthetic fixture within a minute on a desktop browser, with a separate small-screen layout check. Cap files at 64 MiB, individual lines at 4 MiB and the timeline at 50,000 calls. Parse in a worker and render a window of calls. Report limits instead of accepting a silently truncated session.

## Distribution and acceptance

A dependency-free web app assembled as a single downloadable HTML with the same public demo on GitHub Pages. Include English and Chinese quick starts, data accounting notes, a local test command, CI and a tagged release with a digest. The builder chooses the exact visual language and implementation details. Verify parsing fixtures and round-trip export privacy, loading and using the offline file in a clean browser, mobile layout, network isolation, and the served artifact. Daily upkeep focuses on real feedback, regressions, format drift and measured improvements in this repository alone. No automatic posting of user data, credentials, paid integrations or unsolicited marketing.
