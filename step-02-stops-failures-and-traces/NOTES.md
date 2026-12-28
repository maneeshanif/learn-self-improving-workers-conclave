# Step 02 notes

Model: claude-haiku-5-5
Route: On my own
Hours:

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| The run's limits and retries (design call) | Option A (chosen): 3 turns, $0.01 cost cap per run, 60 seconds per request, 180 seconds per run. Retry 429, 500, 529, timeouts and network errors 2 times, waiting 2 then 5 seconds; stop immediately on 400 and 401. At a limit, hand back the checked results with a clear partial-result warning, list the unchecked invoices and mark them as not checked.<br><br>Option B: 5 turns, $0.02 cost cap, 120 seconds per request, 300 seconds per run, 3 retries instead of 2. Rejected because it gives broken runs more time and money to waste, while the normal workflow only needs 3 turns and costs around $0.003. | Me | 3 turns: the normal run completes in 3 calls. $0.01: more than 3 times the normal run cost, room for longer runs without a broken run consuming much of the $1 month. Time: a normal run takes around 18 seconds, so there is room for delays and retries. Retries: temporary service problems may recover; invalid requests or authentication errors need fixing. Partial results: users get useful verified information without thinking the whole run completed. | Real usage data showing that legitimate runs frequently hit these limits or fail because of temporary service issues. |
