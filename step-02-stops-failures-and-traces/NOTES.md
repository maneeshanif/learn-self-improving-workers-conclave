# Step 02 notes

Model: claude-haiku-5-5
Route: On my own
Hours: total about 2

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| The run's limits and retries (design call) | Option A (chosen): 3 turns, $0.01 cost cap per run, 60 seconds per request, 180 seconds per run. Retry 429, 500, 529, timeouts and network errors 2 times, waiting 2 then 5 seconds; stop immediately on 400 and 401. At a limit, hand back the checked results with a clear partial-result warning, list the unchecked invoices and mark them as not checked.<br><br>Option B: 5 turns, $0.02 cost cap, 120 seconds per request, 300 seconds per run, 3 retries instead of 2. Rejected because it gives broken runs more time and money to waste, while the normal workflow only needs 3 turns and costs around $0.003. | Me | 3 turns: the normal run completes in 3 calls. $0.01: more than 3 times the normal run cost, room for longer runs without a broken run consuming much of the $1 month. Time: a normal run takes around 18 seconds, so there is room for delays and retries. Retries: temporary service problems may recover; invalid requests or authentication errors need fixing. Partial results: users get useful verified information without thinking the whole run completed. | Real usage data showing that legitimate runs frequently hit these limits or fail because of temporary service issues. |
| The run's limits and retries (design call, final, 29 Dec 2026) | Changed from Option A after the challenge | Me | 5 turns (was 3), to allow an extra lookup or recovery call. Cost cap stays $0.01. 60 seconds per request and 180 seconds per run stay, and retries must respect the overall time budget. A limited run hands back only fully checked invoices, how many were checked and how many remain, marked incomplete; the rest are left for a separate run. 600 invoices should go in smaller batches, not a bigger budget | Real usage data showing that legitimate runs frequently hit these limits or fail because of temporary service issues |
| A record_verdict tool, so each verdict is saved as it is checked | Verdicts only in the last reply; save each as it goes | Claude's suggestion I accepted | It keeps partial results | (not stated) |

## Cost with and without caching

The system prompt and tool definitions (1,156 tokens) are marked for caching.

| Run | Cache write | Cache read | Cost |
| --- | --- | --- | --- |
| 1 | 1,156 | 3,468 | $0.004350 |
| 2, straight after | 0 | 4,624 | $0.004370 |

Run 2 without caching would have cost about $0.004786 (computed from the same token counts, not run), so caching saved about $0.0004, or 9%. The two runs cost almost the same: the cache saved $0.000133 on run 2's first call, and longer output took it back. Output is about half of the cost, and caching doesn't touch it.


## Practice questions

Practice: 8 of 13 (1 C, 2 D, 3 A, 4 A, 7 D), 29 December 2026
Missed: 1 (Domain 1, to re-read 21.8), 2 (Domain 2, to re-read 30.4), 3 (Domain 2, to re-read 21.8), 4 (Domain 4, to re-read 21.10), 7 (Domain 5, to re-read 21.12)

## Reflection

**What I learned:** I learned how to manage turn limits, retries, cost budgets, partial results and tracing.

**What was hard, and how I got past it:** The hard part was understanding failure handling and cost control, and I got past it by testing different scenarios and studying the traces.

**What I will learn next on my own:** Next I will learn more about tracing and handling real API failures on my own.
