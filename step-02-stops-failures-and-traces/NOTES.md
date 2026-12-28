# Step 02 notes

Model: claude-haiku-5-5
Route: On my own
Hours:

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| The run's limits and retries (design call) | Option A (chosen): 3 turns, $0.01 cost cap per run, 60 seconds per request, 180 seconds per run. Retry 429, 500, 529, timeouts and network errors 2 times, waiting 2 then 5 seconds; stop immediately on 400 and 401. At a limit, hand back the checked results with a clear partial-result warning, list the unchecked invoices and mark them as not checked.<br><br>Option B: 5 turns, $0.02 cost cap, 120 seconds per request, 300 seconds per run, 3 retries instead of 2. Rejected because it gives broken runs more time and money to waste, while the normal workflow only needs 3 turns and costs around $0.003. | Me | 3 turns: the normal run completes in 3 calls. $0.01: more than 3 times the normal run cost, room for longer runs without a broken run consuming much of the $1 month. Time: a normal run takes around 18 seconds, so there is room for delays and retries. Retries: temporary service problems may recover; invalid requests or authentication errors need fixing. Partial results: users get useful verified information without thinking the whole run completed. | Real usage data showing that legitimate runs frequently hit these limits or fail because of temporary service issues. |
| The run's limits and retries (design call, final, 29 Dec 2026) | Changed from Option A after the challenge | Me | 5 turns (was 3), to allow an extra lookup or recovery call. Cost cap stays $0.01. 60 seconds per request and 180 seconds per run stay, and retries must respect the overall time budget. A limited run hands back only fully checked invoices, how many were checked and how many remain, marked incomplete; the rest are left for a separate run. 600 invoices should go in smaller batches, not a bigger budget | Real usage data showing that legitimate runs frequently hit these limits or fail because of temporary service issues |
