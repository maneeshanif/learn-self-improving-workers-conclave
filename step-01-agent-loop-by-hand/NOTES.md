# Step 01 notes

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| What counts as a match (design call) | Option A: strict exact match. Match only when PO qty == invoice qty, PO unitPrice == invoice unitPrice, and GRN qtyReceived == invoice qty. Cost: simple, no wrong auto-matches. Fails: KF-INV-3004 (1026 vs 950 PKR, +76/unit = +8%), KF-INV-3009 (billed 11, received 7), KF-INV-3107 (duplicate of KF-INV-3006), KF-WS-17 (credit slip with positive 4800 total). Everything planted goes to a person.<br><br>Option B (chosen): auto-match within a small price/qty tolerance; flag anything outside, plus duplicates and credits, for a person. Cost: more moving parts to define and test. KF-INV-3004 (+8%) likely still flags; KF-INV-3009 shortage flags; duplicate flags; KF-WS-17 flags as credit-not-invoice. | Me | its best like not dterministic and not full human | |
