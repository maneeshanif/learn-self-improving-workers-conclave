# Checker report: step check of step-03-connector-as-hands

Made by the work-checker skill (scripts/check.py). No AI: the same files always give the same report. Saved unedited; to change it, run the check again.

**Read:** `step-03-connector-as-hands\README.md` (its Submission checklist); the files in `step-03-connector-as-hands`; git (tracked files, the design-call commit, tags, changes); `npm run typecheck`, `npm test` in each part, and the architecture check; the deployed connector and portal, called without signing in

## Exceptions to look into (16)

- [ ] NOTES.md: no `Hours:` line with numbers (layout in docs/notes-template.md)
- [ ] Git and the design call: commit `3848e88` doesn't touch the step's NOTES.md, where the Decisions table is
- [ ] Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] The bootcamp's stack, tenancy and safety rules (AGENTS.md): still there: `step-03-connector-as-hands\connector\wrangler.jsonc` (convert with cf migrate, AGENTS.md Tech stack)
- [ ] The bootcamp's stack, tenancy and safety rules (AGENTS.md): wrangler is in `step-03-connector-as-hands\connector\package.json`
- [ ] The bootcamp's stack, tenancy and safety rules (AGENTS.md): its deploy script runs wrangler: npm run build:skills && npm run build:widgets && wrangler deploy
- [ ] The bootcamp's stack, tenancy and safety rules (AGENTS.md): a module-level collection is written to: `step-03-connector-as-hands\connector\scripts\evals.ts` line 68 (`rows`); `step-03-connector-as-hands\connector\scripts\evals.ts` line 89 (`runResults`); `step-03-connector-as-hands\connector\scripts\evals.ts` line 108 (`confusions`) (check it is a constant, not data)
- [ ] Typecheck, tests, eval and architecture (--run): `npm test` in `step-03-connector-as-hands\connector` exited with code 1. What it said: {"event":"span","name":"db.transaction","durationMs":19871,"orgId":"org_somebody_else","errorType":"Error"} | {"event":"span","name":"db.transaction","durationMs":6,"orgId":"d456dcf2-01da-4e1e-8163-aa19e38931b6","errorType":"Error"} | {"event":"tool_call","tool":"add_policy_document","orgId":"d456dcf2-01da-4e1e-8163-aa19e38931b6","userId":"cIa08lWUEYtAEmWy9r9ZxgQ003asbQef","requestId":"c5bf2f79-fb16-4856-86f6-a626dfb827c9","durationMs":92,"outcome":"error"} | {"event":"span","name":"db.transacti
- [ ] The live connector and portal (--live): it answered HTTP 403, not 401: clients only start sign-in on a 401
- [ ] The live connector and portal (--live): no `resource_metadata="…"` in the WWW-Authenticate header

## What the code checked

**Files and run evidence the step asks for**

| Check | Result |
| --- | --- |
| `NOTES.md` | yes |
| `run.md` | yes |
| `trace.png` | yes |
| `.env.example` | yes |
| `.dev.vars.example` | yes |
| `ARCHITECTURE.md` | yes |

**NOTES.md**

| Check | Result |
| --- | --- |
| A Route line (one route kept) | yes |
| An Hours line with your hours | **no**: no `Hours:` line with numbers (layout in docs/notes-template.md) |
| A Model line naming the model the worker ran on | yes |
| A practice record (`Practice: 11 of 13 (...)`) | yes |
| A Decisions table | yes |
| The Decisions table has a row marked **Me** | yes |
| Reflection: what you learned | yes |
| Reflection: what was hard and how you got past it | yes |
| Reflection: what you will learn next on your own | yes |

**Git and the design call**

| Check | Result |
| --- | --- |
| `.dev.vars` (local secrets) is not committed | yes |
| `.env` (local secrets) is not committed | yes |
| `node_modules/` is not committed | yes |
| `.wrangler/` is not committed | yes |
| `.cloudflare/` is not committed | yes |
| `dist/` (build output) is not committed | yes |
| A lockfile is committed beside `step-03-connector-as-hands/connector/package.json` | yes |
| A lockfile is committed beside `step-03-connector-as-hands/worker/package.json` | yes |
| The design-call commit holds the decision, not code | yes |
| The design-call commit changes NOTES.md | **no**: commit `3848e88` doesn't touch the step's NOTES.md, where the Decisions table is |
| Code was committed after the design call | yes |
| Tag step-03-done | not checked: not tagged yet: tag the commit in GitHub Desktop once the step is finished |
| Everything is committed | yes |

**Secrets**

| Check | Result |
| --- | --- |
| `step-03-connector-as-hands\connector\.dev.vars` line 7 | **no**: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\.dev.vars` line 9 | **no**: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\.dev.vars` line 11 | **no**: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\.dev.vars` line 1 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\vitest.config.ts` line 73 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\vitest.config.ts` line 74 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |
| `step-03-connector-as-hands\connector\scripts\generate-schema.ts` line 19 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |

**The bootcamp's stack, tenancy and safety rules (AGENTS.md)**

| Check | Result |
| --- | --- |
| The step has its own package.json files | yes |
| No wrangler config: Workers are configured in cloudflare.config.ts | **no**: still there: `step-03-connector-as-hands\connector\wrangler.jsonc` (convert with cf migrate, AGENTS.md Tech stack) |
| No wrangler dependency | **no**: wrangler is in `step-03-connector-as-hands\connector\package.json` |
| No earlier step's Worker name left in the config | yes |
| Zod 4 in every part that uses it | yes |
| A `dev` script | yes |
| A `test` script | yes |
| A `typecheck` script | yes |
| `step-03-connector-as-hands\connector\package.json` deploys with cf | **no**: its deploy script runs wrangler: npm run build:skills && npm run build:widgets && wrangler deploy |
| MCP SDK v2 (@modelcontextprotocol/server), not v1 | yes |
| No deprecated McpAgent class | yes |
| The connector uses createMcpHandler | yes |
| No data kept in a deployed Worker's memory between requests | **no**: a module-level collection is written to: `step-03-connector-as-hands\connector\scripts\evals.ts` line 68 (`rows`); `step-03-connector-as-hands\connector\scripts\evals.ts` line 89 (`runResults`); `step-03-connector-as-hands\connector\scripts\evals.ts` line 108 (`confusions`) (check it is a constant, not data) |
| A run budget in the code (turns, dollars, time) | yes |
| No tool input takes a company or user ID | yes |
| Migrations force row-level security | yes |
| No role is given BYPASSRLS | yes |
| The company is set per transaction with set_config | yes |
| ARCHITECTURE.md is in the step | yes |

**Exam rules**

| Check | Result |
| --- | --- |
| No Mock A or Mock B question copied into a file you wrote | yes |

**Typecheck, tests, eval and architecture (--run)**

| Check | Result |
| --- | --- |
| `step-03-connector-as-hands\connector`: `npm run typecheck` passes | yes |
| `step-03-connector-as-hands\connector`: `npm test` passes | **no**: `npm test` in `step-03-connector-as-hands\connector` exited with code 1. What it said: {"event":"span","name":"db.transaction","durationMs":19871,"orgId":"org_somebody_else","errorType":"Error"} | {"event":"span","name":"db.transaction","durationMs":6,"orgId":"d456dcf2-01da-4e1e-8163-aa19e38931b6","errorType":"Error"} | {"event":"tool_call","tool":"add_policy_document","orgId":"d456dcf2-01da-4e1e-8163-aa19e38931b6","userId":"cIa08lWUEYtAEmWy9r9ZxgQ003asbQef","requestId":"c5bf2f79-fb16-4856-86f6-a626dfb827c9","durationMs":92,"outcome":"error"} | {"event":"span","name":"db.transacti |
| `step-03-connector-as-hands\worker`: `npm run typecheck` passes | yes |
| `step-03-connector-as-hands\worker`: `npm test` passes | yes |
| `step-03-connector-as-hands\worker`: `test` summary | yes: Test Files  1 passed (1) / Tests  21 passed (21) / Duration  2.71s (import 93%, tests 3%, transform 3%, worker 1%) |
| `step-03-connector-as-hands\connector\scripts\check-architecture.sh` passes | yes |

**The live connector and portal (--live)**

| Check | Result |
| --- | --- |
| The connector refuses a call without sign-in | yes |
| It answers 401 without a token | **no**: it answered HTTP 403, not 401: clients only start sign-in on a 401 |
| The 401 names its resource metadata (WWW-Authenticate) | **no**: no `resource_metadata="…"` in the WWW-Authenticate header |
| It refuses a made-up token | yes |
| Anything behind sign-in | not checked: the checker never signs in, so the worker's runs, the portal's pages and each company's data are yours to test, signed in as two different companies (your run.md, trace.png and portal.png) |


Seal (lets `stepcheck` confirm this report is unedited): 977857cd4fa2d03e
