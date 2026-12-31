# Step 04 notes

Connector: https://lsiw-step-03-connector.manees7865.workers.dev/mcp (step 3's; see Decisions)

Model: claude-haiku-5-5

## The map: where each part of my step 3 loop goes

Claude drafted this table and the next one at my request, from the Agent SDK docs (package version 0.3.358, read 31 December 2026). The code is in `worker/src/agent.ts`. It has been tested against a pretend API and connector, not yet against the real ones.

| Part of my loop | With the SDK | What happens | What I still do |
| --- | --- | --- | --- |
| 1. Calls the model | Does it | `query()` starts a Claude Code process on my machine, and it calls the API | Pass the model and my system prompt |
| 2. Keeps the conversation | Does it | It also writes a transcript to disk by default | Set `persistSession: false` unless I need to resume |
| 3. Connects to the connector, four read tools only | Does it differently | **My machine calls the connector**, not the Model API. `allowedTools` only approves calls, it does not hide other tools | Pass the token in `mcpServers` headers, and block every other tool |
| 4. Runs my local tool | Does it differently | It runs a tool I register with `tool()` and sends the result back | The tool's code and its checks, including the unused-credit rule |
| 5. Goes around until finished | Does it | | Set `maxTurns` |
| 6. Retries a failed call | Does it differently | 10 retries and 10 minutes per attempt by default | Set `CLAUDE_CODE_MAX_RETRIES` and `API_TIMEOUT_MS` |
| 7. Limits on turns, time and dollars | Does it differently | `maxTurns` and `maxBudgetUsd` have no default. The dollar cap is an estimate and can be passed. No run time limit | Set both, and stop the run myself after my time limit |
| 8. Trace | Does it differently | Its own telemetry is off by default and records no content | Keep my spans, built from the messages: session id, request id, cost |
| 9. Prompt caching | Does it | Automatic, kept for 5 minutes with an API key | Check the cache numbers |

## Defaults that matter for an unattended worker

I approved the "Changed to" column; it is set in `worker/src/agent.ts`.

| Setting | Default | Changed to | Why |
| --- | --- | --- | --- |
| `tools` | Claude Code's built-in tools (files, shell, web) | `[]` | The job needs none of them |
| `allowedTools` | empty | the four read tools and `record_verdict` | Approves these without asking; `propose_ready_to_pay` stays off the list so my callback is asked |
| `permissionMode` | `default`, unless a settings file says otherwise | `default`, set in code | A tool nothing approves is refused |
| `settingSources` | loads user, project and local settings | `[]` | Settings on my machine could add rules or tools |
| `strictMcpConfig` | `false` | `true` | Otherwise other MCP servers on this machine can join the run |
| `env` | the process inherits everything | only what it needs | Today that would include both companies' client secrets |
| `persistSession` | `true`, under `~/.claude/projects/` | `true` for triage runs, kept in the git-ignored `worker/state/sessions/` | A run that stops for my approval can only resume from its saved conversation. It holds supplier data; the SDK deletes old sessions after 30 days |
| `maxTurns` | none | 5 | My step 3 limit |
| `maxBudgetUsd` | none | 0.02 for the whole run, both halves | A run that resumes calls the model again |
| `CLAUDE_CODE_MAX_RETRIES` | 10 | 2 | As many as my loop |
| `API_TIMEOUT_MS` | 600000 | 90000 | My step 3 limit |
| `ENABLE_TOOL_SEARCH` | connector tools are loaded on demand | `false` | Four tools need no search, and searching costs turns |
| `systemPrompt` | a minimal prompt | my own string | My rules |
| Telemetry | off | off | My own spans stay the record |

## What building it showed

Claude wrote this list, from tests of the real SDK against a pretend API and connector.

- **The connector's "this is data" line is dropped.** The SDK passes the model only the structured copy of an answer. A hook puts the line back.
- **A failed connector does not stop the model call.** The worker now asks the connector itself before starting the SDK.
- **No strict mode** for a tool made with `tool()`, as far as I found. `record_verdict` still checks its input in my code.
- **The SDK adds to each request** a description of the computer (working folder, system), its own opening line, and `effort: medium` with adaptive thinking. My step 3 loop sent none of these.
- **Also set:** `CLAUDE_CODE_MAX_OUTPUT_TOKENS` 8000, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 1 and `CLAUDE_CODE_DISABLE_AUTO_MEMORY` 1.

## Step 3 loop against the SDK: Karachi Foods

Claude wrote this from the run output. Both runs used the step 3 connector.

| | Step 3, my loop | Step 4, first run | Step 4, after the connector fix |
| --- | --- | --- | --- |
| Turns | 2 | 5 (turn limit) | 4 |
| Tool calls, failed | 56, 0 | 71, 29 | 56, 0 |
| Documents checked | 15 of 15 | 14 of 15 | 15 of 15 |
| Match, mismatch, needs a person | 10, 2, 3 | 0, 0, 14 | 10, 2, 3 |
| Cost | $0.006185 | $0.006684 | $0.005588 |

- **What failed first:** `get_purchase_order` returned a `line_no` field its output schema forbids. The Model API did not check this; the SDK does. Fixed in the step 3 and step 4 connector code, and step 3's was redeployed.
- **Trace:** the SDK run has a session id and one request id per model call. Tool calls on the connector now have a measured time. A model call's time is measured from the last tool answer, so it is close but not exact.

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| Where a run waits when a proposal needs my approval | Wait in the terminal until I type yes or no. Save the run, end it, and resume when I answer | Me | (not stated; I chose it for the case where I am away for two hours) | A person who always answers within minutes |
| What counts as done (design call, first answer) | I can check completion by comparing invoice counts, or by comparing the actual invoice IDs | Me | I would choose ID-based checking because it catches missing and duplicate invoices. I also want every verdict to have supporting evidence. If any check fails, the worker should stop and send the results for human review instead of continuing | (not stated yet) |
| What counts as done (design call, final) | Kept the ID check after the challenge, adding that the worker confirms it read the complete invoice list. Options weighed: counting against comparing IDs; holding only the failed documents against stopping the whole run | Me | If one invoice fails the check, I want the whole run to stop. The worker should save all 14 results, but none should go for approval until the problem is reviewed. It should notify the Stockroom owner immediately and explain which invoice failed and why. After a person fixes or reviews the issue, the worker can run the checks again | (not stated yet) |
| Dollar cap for a run with an approval | Keep $0.01. Raise to $0.02 for the whole run, counting both halves | Claude's suggestion I accepted | A resumed run calls the model again | A run that costs much less or more than expected |
| How many times a run pauses | Once per invoice. One call with every match, answered invoice by invoice | Claude's suggestion I accepted | One pause and one resume, not up to ten | A person who needs to answer invoices at different times |
| Which connector step 4 runs against (the free Cloudflare plan is full: 10 of 10 D1, 10 of 10 Hyperdrive) | A: step 3's live connector. B: run the step 4 copy on my computer. C: delete old Part I resources and deploy | Claude's suggestion I accepted | Preserve my completed Part I work | Room on Cloudflare, or a step that changes the connector |
