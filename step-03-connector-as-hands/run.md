# Step 03 run record

A real run on 31 December 2026 (Pakistan time) through the MCP connector. `trace.png` is a picture of its trace as printed by `npm run trace`.

| | |
| --- | --- |
| Trigger | `npm run triage -- --company karachi-foods`, started by hand |
| Company | karachi-foods, signed in as its service identity |
| Model | claude-haiku-5-5 |
| Connector | https://lsiw-step-03-connector.manees7865.workers.dev/mcp, beta `mcp-client-2025-11-20` |
| Tools called | On the connector: list_open_invoices 1, get_invoice 14, get_purchase_order 13, get_goods_receipt 13. In the worker: record_verdict 15. None failed |
| Stop reason | finished, 2 of 5 turns |
| Cost | $0.005837, computed from usage (the call that timed out is not in it) |
| Request ids | req_011CiYc1p7ugF33BDcqKerRm, req_011CiYc69Trh4pugunLXuczu (the timed-out call returned none) |

## Compared with step 02 (Karachi Foods)

| | Step 02: tools read local files | Step 03: connector |
| --- | --- | --- |
| Turns | 4 | 2 |
| Tool calls | 42 | 56 (14 are get_invoice: the list no longer carries the lines) |
| Cost | $0.004370 | $0.005837 |
| Documents | 15 | 15 (14 invoices and 1 supplier credit) |
| Verdicts | 11 match, 2 mismatch, 2 needs a person | 10 match, 2 mismatch, 3 needs a person |

## What differed or went wrong

- **The first model call timed out after 60 seconds** and the retry succeeded. The reads now run inside one long model call. The Lahore Traders call took 59 seconds, so the 60-second limit from the design call is too tight here.
- **KF-INV-3002 changed from match to needs a person**, because an unused credit is held against it. LT-INV-3002 is in the same situation and was marked match. The rule does not say what an open credit means for its invoice, so the model decided it two ways.
- The connector's tools are not in strict mode (only `record_verdict` is). The connector validates their inputs itself.

## After this run: new time limits

The limits are now 90 seconds per call and 300 per run (NOTES.md, Decisions). Two more Karachi Foods runs finished with no timeout, their long calls taking 62.8 and 58.0 seconds, so the first would have timed out under the old limit. The first of the two marked KF-INV-3002 as match and the second did not, from the same records.

## After the credit rule

The open-credit rule is now decided (NOTES.md): only the invoice a credit is recorded against needs a person, and the worker refuses a match verdict for it. One run per company on that code: both finished, 15 of 15 checked, 10 match, 2 mismatch, 3 needs a person, no failed tool calls. KF-INV-3002 and LT-INV-3002 are needs a person; the same supplier's other invoices are not. Karachi Foods $0.006185, Lahore Traders $0.005923. The table and output above are from the earlier run.

## Lahore Traders

`npm run triage -- --company lahore-traders`: finished, 2 turns, 15 of 15 checked (11 match, 2 mismatch, 2 needs a person), $0.006353, request ids req_011CiYc6gb7b9Xh7fhGdvw3N and req_011CiYcB2p99LHzVjxAD6Q1m. No Lahore run of step 02 was recorded to compare it with.

## Not verified

- The cost has not been compared with the Console's bill, so whether the timed-out call was charged is unknown.
- The reply does not say how long each server-side call took, so their spans have no duration.
- The retries of a connector call that fails, the caps and the partial-result warning were tested with a fake client only.

## Output (Karachi Foods)

```text
turn 1: stop_reason=tool_use, in 91, cache write 10350, cache read 8317, out 5699, $0.004236
turn 2: stop_reason=end_turn, in 15575, cache write 0, cache read 1771, out 52, $0.001601

checked: 15, not checked: 0
  KF-INV-3001  match  17 at 7200 billed, PO 17 at 7200, received 17.
  KF-INV-3002  needs_person  Lines match (24 at 2400, received 24), but unused supplier credit KF-WS-17 for 4800 is held against this bill.
  KF-INV-3003  match  31 at 6100 billed, PO 31 at 6100, received 31.
  KF-INV-3004  mismatch  Unit price 1026 billed vs PO 950, about 8% above the 2% tolerance; quantity 38 matches PO and receipt.
  KF-INV-3005  match  14 at 7200 billed, PO 14 at 7200, received 14.
  KF-INV-3006  match  21 at 2400 billed, PO 21 at 2400, received 21; this is the earlier of two bills on KF-PO-1006.
  KF-INV-3007  match  28 at 6100 billed, PO 28 at 6100, received 28.
  KF-INV-3008  match  35 at 950 billed, PO 35 at 950, received 35.
  KF-INV-3009  mismatch  Billed quantity 11 but only 7 received (PO 11); price 7200 matches.
  KF-INV-3010  match  18 at 2400 billed, PO 18 at 2400, received 18.
  KF-INV-3011  match  25 at 6100 billed, PO 25 at 6100, received 25.
  KF-INV-3012  match  32 at 950 billed, PO 32 at 950, received 32.
  KF-INV-3013  match  39 at 7200 billed, PO 39 at 7200, received 39.
  KF-INV-3107  needs_person  Second bill on KF-PO-1006: 42 billed against 21 delivered, so it is a duplicate of KF-INV-3006.
  KF-WS-17  needs_person  Unused supplier credit of 4800 from Clifton Packaging, held against KF-INV-3002.

match: 10, mismatch: 2, needs a person: 3
```
