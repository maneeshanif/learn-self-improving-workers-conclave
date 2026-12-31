# Lesson progress

- Step: 04, the Agent SDK (not started)
- Finished: Step 00, 01, 02, 03 (tagged)
- Next: first SDK run hit the turn limit: get_purchase_order returned line_no, which its schema forbids. Fixed in step-04 copy (tested); learner to choose how the running connector gets the fix
- Before any deploy: step-04 connector needs its own D1, KV and Hyperdrive (ids in wrangler.jsonc are still step 3's)
- Check again: a partial result must be safe for whatever reads it next; a deadline longer than the slowest good call; what a trace must hold as evidence; cache lifetime against the gap between calls
