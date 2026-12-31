# Check of step-03-connector-as-hands before commit

Checked on 31 December 2026 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** Claude Code on my computer, with `--run` and `--live`, with `PYTHONUTF8=1` (the script crashed on Windows without it).

## 1. What the code found

16 exceptions. Grouped, with the likely cause:

- [ ] **"no `Hours:` line with numbers"**. True: the line is empty.
- [ ] **"commit `3848e88` doesn't touch the step's NOTES.md"**. Likely a false alarm: that is a bootcamp commit. My design calls are `b718f86` to `c8444fb`, before the code in `939c400`.
- [ ] **"looks like a Postgres connection string" and "looks like a secret"** (7 lines). Likely false alarms: `.dev.vars` is git-ignored and not tracked, and `vitest.config.ts` holds test dummies. `scripts/generate-schema.ts` line 19 was not opened.
- [ ] **wrangler config, dependency and deploy script** (3). True: the connector copied from Part I still uses `wrangler`; `AGENTS.md` says to convert it with `cf migrate`. Not done in this step.
- [ ] **"a module-level collection is written to"**. Likely a false alarm: `scripts/evals.ts` is a local script, not the deployed Worker.
- [ ] **"`npm test` in connector exited with code 1"**. Run again in batches, all 22 test files passed. One real failure was fixed: `test/sales.test.ts` did not list the five new tables. The others did not come back, likely dropped database connections or time-outs. There has been no single clean full run.
- [ ] **"answered HTTP 403, not 401" and no `resource_metadata`** (2). False alarm: Cloudflare blocks the checker's Python client (`error code: 1010`). A `curl` call without a token got 401 with `resource_metadata`.

## 2. Claude's review: leads to check yourself

- [ ] **Fork synced.** Evidence found: upstream commit `6bfda2c` merged.
- [ ] **Code pushed.** Evidence found in git.
- [ ] **No secrets committed.** Evidence found: `.dev.vars` and `.env` are not tracked.
- [ ] **Connector deployed, URL at the top of NOTES.md.** Evidence found.
- [ ] **Tenant isolation.** Evidence found: `test/ap.test.ts` and `test/service.test.ts` pass; `ap-tools.ts` line 39: "none takes a company or a user".
- [ ] **Only four read-only tools.** Evidence found: `mcp_toolset` with `default_config.enabled: false` in `worker/src/loop.ts`, and the server's own allow list.
- [ ] **`run.md` and `trace.png`.** Evidence found. The table in `run.md` is from the run before the new time limits and the credit rule.
- [ ] **`ARCHITECTURE.md` diagram and rules.** Evidence found, committed before the code. Some rule wording was suggested by an AI assistant, as the file says.
- [ ] **Table of the four tools.** Present, but **not my own**: the file says "Claude wrote this table at my request". The checklist asks for my table.
- [ ] **Practice questions.** Evidence found: "13 of 13".
- [ ] **Decisions.** Evidence found. Several rows say "(not stated)" or "(not stated yet)", and the final credit row was committed together with its code (`d303449`).
- [ ] **Reflection.** Evidence found: three lines.
- [ ] **Tag.** Not done.
- [ ] **Strict tool definitions.** `run.md`: "The connector's tools are not in strict mode (only `record_verdict` is)." Check what the step asks for.

## 3. Not checked

The defence video, the deployed secrets, and `trace.png` by eye.

## 4. Your decisions

- [ ] Your hours.
- [ ] Whether to rewrite the four-tool table in your own words.
- [ ] Whether to convert the connector from `wrangler` to `cf` now or in a later step.
