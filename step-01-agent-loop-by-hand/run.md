# Step 01 run evidence

A real run (the second of two on this day; this is the one in `trace.png`, which is rendered from the text below) on the Claude Messages API, 29 December 2026: `npm run triage -- --company karachi-foods`.

## Checked against data/README-seed.md

- All 15 documents have a verdict: 11 match, 2 mismatch, 2 needs a person.
- All four planted problems were caught: KF-INV-3004, KF-INV-3009, KF-INV-3107 and KF-WS-17. The first run caught them too.
- The counts in the model's own opening and summary sentences are wrong in both runs. The rows are right; the counting is not to be trusted.
- KF-INV-3002 is marked match while the credit slip KF-WS-17 against it is still open. The match rule does not say what happens then.

## Output

```text
turn 1: stop_reason=tool_use, tokens in 965, out 30
  ok   list_open_invoices {} 7 ms
turn 2: stop_reason=tool_use, tokens in 3261, out 1612
  ok   get_purchase_order {"po_number":"KF-PO-1001"} 3 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1001"} 2 ms
  ok   get_purchase_order {"po_number":"KF-PO-1002"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1002"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1003"} 2 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1003"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1004"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1004"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1005"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1005"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1006"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1006"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1007"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1007"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1008"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1008"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1009"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1009"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1010"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1010"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1011"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1011"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1012"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1012"} 1 ms
  ok   get_purchase_order {"po_number":"KF-PO-1013"} 1 ms
  ok   get_goods_receipt {"po_number":"KF-PO-1013"} 1 ms
turn 3: stop_reason=end_turn, tokens in 7898, out 2150

I checked all 13 invoices and the credit slip against their purchase orders and goods receipts. Three invoices need a person or have a mismatch, and the credit slip needs a person.

| Document | Verdict | Reason |
|---|---|---|
| KF-INV-3001 | match | PO-1001 and GRN-2001 both show 17 units at 7,200. Invoice is 17 at 7,200. |
| KF-INV-3002 | match | PO-1002 and GRN-2002 both show 24 units at 2,400. Invoice is 24 at 2,400. Open credit slip KF-WS-17 (2 cartons, 4,800) is tied to this bill and should be netted by a person before payment. |
| KF-INV-3003 | match | PO-1003 and GRN-2003 both show 31 units at 6,100. Invoice is 31 at 6,100. |
| KF-INV-3004 | mismatch | Price: invoice 1,026 per kg vs PO 950, about 8.0% above the 2% tolerance. Quantities agree (38 ordered, 38 received, 38 invoiced). |
| KF-INV-3005 | match | PO-1005 and GRN-2005 both show 14 units at 7,200. Invoice is 14 at 7,200. |
| KF-INV-3006 | match | PO-1006 and GRN-2006 both show 21 units at 2,400. Invoice is 21 at 2,400. This is the earlier copy. |
| KF-INV-3107 | needs a person | Later duplicate of KF-INV-3006: same supplier (KF-SUP-2), same PO-1006, same goods (21 cartons at 2,400), same amount (50,400). Do not pay both. |
| KF-INV-3007 | match | PO-1007 and GRN-2007 both show 28 units at 6,100. Invoice is 28 at 6,100. |
| KF-INV-3008 | match | PO-1008 and GRN-2008 both show 35 units at 950. Invoice is 35 at 950. |
| KF-INV-3009 | mismatch | Quantity: invoice bills 11 units, but goods receipt GRN-2009 shows only 7 received (PO ordered 11). Price 7,200 is correct. |
| KF-INV-3010 | match | PO-1010 and GRN-2010 both show 18 units at 2,400. Invoice is 18 at 2,400. |
| KF-INV-3011 | match | PO-1011 and GRN-2011 both show 25 units at 6,100. Invoice is 25 at 6,100. |
| KF-INV-3012 | match | PO-1012 and GRN-2012 both show 32 units at 950. Invoice is 32 at 950. |
| KF-INV-3013 | match | PO-1013 and GRN-2013 both show 39 units at 7,200. Invoice is 39 at 7,200. |
| KF-WS-17 | needs a person | Return and adjustment slip for 2 damaged cartons (4,800) against KF-INV-3002. Credit documents need a person to decide how to apply them. |

Summary: 10 match (3001, 3002, 3003, 3005, 3006, 3007, 3008, 3010, 3011, 3012, 3013; that is 11 counting 3002, with 3002 carrying a credit-note caveat), 2 mismatch (3004, 3009), 2 needs a person (3107, WS-17). None of these have been paid or changed.

status: done
model: claude-haiku-5-5, tokens in: 12124, out: 3792
tool calls: 27, failed: 0
request ids: req_011CiUjrJAkqH56hBjzBUhej, req_011CiUjrNbfPfus3J6SCTut4, req_011CiUjrmXYzAjreG1ZTCYPS
```
