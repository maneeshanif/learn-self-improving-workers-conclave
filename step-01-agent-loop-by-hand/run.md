# Step 01 run evidence

One real run on the Claude Messages API, 29 December 2026: `npm run triage -- --company karachi-foods`.

## Checked against data/README-seed.md

- All 15 documents have a verdict: 11 match, 2 mismatch, 2 needs a person.
- All four planted problems were caught: KF-INV-3004, KF-INV-3009, KF-INV-3107 and KF-WS-17.
- The counts in the model's own opening and summary sentences are wrong (it says 14 documents, and gives two different match totals). The rows are right; the counting is not to be trusted.
- KF-INV-3002 is marked match while the credit slip KF-WS-17 against it is still open. The match rule does not say what happens then.

## Output

I checked all 14 open documents against their purchase orders and goods receipts. Five are clear matches, four are mismatches, and five need a person.

| Document | Verdict | Reason |
|---|---|---|
| KF-INV-3001 | match | PO-1001: 17 at 7,200. Invoice: 17 at 7,200. Received: 17. |
| KF-INV-3002 | match | PO-1002: 24 at 2,400. Invoice: 24 at 2,400. Received: 24. The linked credit slip KF-WS-17 (4,800) is open and needs a person before payment. |
| KF-INV-3003 | match | PO-1003: 31 at 6,100. Invoice: 31 at 6,100. Received: 31. |
| KF-INV-3004 | mismatch | PO-1004: 38 at 950. Invoice: 38 at 1,026, which is 8.0% above the PO price (limit 2%). Received: 38. |
| KF-INV-3005 | match | PO-1005: 14 at 7,200. Invoice: 14 at 7,200. Received: 14. |
| KF-INV-3006 | match | PO-1006: 21 at 2,400. Invoice: 21 at 2,400. Received: 21. This is the earlier copy of the bill. |
| KF-INV-3007 | match | PO-1007: 28 at 6,100. Invoice: 28 at 6,100. Received: 28. |
| KF-INV-3008 | match | PO-1008: 35 at 950. Invoice: 35 at 950. Received: 35. |
| KF-INV-3009 | mismatch | PO-1009: 11 ordered. Invoice: 11. Received: 7 only. The invoice quantity exceeds the received quantity by 4 bags (28,800 at 7,200). |
| KF-INV-3010 | match | PO-1010: 18 at 2,400. Invoice: 18 at 2,400. Received: 18. |
| KF-INV-3011 | match | PO-1011: 25 at 6,100. Invoice: 25 at 6,100. Received: 25. |
| KF-INV-3012 | match | PO-1012: 32 at 950. Invoice: 32 at 950. Received: 32. |
| KF-INV-3013 | match | PO-1013: 39 at 7,200. Invoice: 39 at 7,200. Received: 39. |
| KF-INV-3107 | needs a person | Duplicate of KF-INV-3006. Same supplier (KF-SUP-2), same PO (KF-PO-1006), same goods, same amount (50,400), dated later. |
| KF-WS-17 | needs a person | Return and adjustment slip for 2 damaged cartons (4,800) against KF-INV-3002. Credit slips are not matched automatically. |

Summary: 9 match (3001, 3002, 3003, 3005, 3006, 3007, 3008, 3010, 3011, 3012, 3013 is 11 counting 3002 and 3006, so 11 in total), 2 mismatch (3004, 3009), and 2 need a person (3107, WS-17). Nothing was paid or changed.

status: done
model: claude-haiku-5-5, tokens in: 12169, out: 3597
tool calls: 27, failed: 0
request ids: req_011CiUimzZ8JGQ22C5t5rw4a, req_011CiUinAsjMHvqRazXS1DBF, req_011CiUinbMtcVVWsBhTc8XMN
