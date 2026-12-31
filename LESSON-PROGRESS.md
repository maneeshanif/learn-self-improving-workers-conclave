# Lesson progress

- Step: 04, the Agent SDK (not started)
- Finished: Step 00, 01, 02, 03 (tagged)
- Next: map and defaults drafted in step-04 NOTES.md; waiting for learner approval before code. Their guess was 1,2,4,5; the connector now being called from the worker changes ARCHITECTURE.md (theirs to change)
- Before any deploy: step-04 connector needs its own D1, KV and Hyperdrive (ids in wrangler.jsonc are still step 3's)
- Check again: a partial result must be safe for whatever reads it next; a deadline longer than the slowest good call; what a trace must hold as evidence; cache lifetime against the gap between calls
