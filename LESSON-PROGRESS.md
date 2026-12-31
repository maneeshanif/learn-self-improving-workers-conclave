# Lesson progress

- Step: 04, the Agent SDK (not started)
- Finished: Step 00, 01, 02, 03 (tagged)
- Next: instruction 3 done (SDK run 15/15, $0.0056). Ask why it cost less with more turns, then instruction 4 (propose_ready_to_pay, callback and approval)
- Before any deploy: step-04 connector needs its own D1, KV and Hyperdrive (ids in wrangler.jsonc are still step 3's)
- Check again: a partial result must be safe for whatever reads it next; a deadline longer than the slowest good call; what a trace must hold as evidence; cache lifetime against the gap between calls
