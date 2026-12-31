# Step 03 notes

Connector: https://lsiw-step-03-connector.manees7865.workers.dev/mcp

Model: claude-haiku-5-5
Route: On my own
Practice: 13 of 13 (1 C, 2 C, 3 B, 4 A, 5 C, 6 B, 7 C, 8 D, 9 B, 10 B C, 11 D, 12 B, 13 A)

Missed: none

Hours: About 10 hours

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| How the tables record supplier credits (design call) | Option A (chosen): a separate credits table with a positive amount (4,800 PKR). Option B: the same invoices table with a negative amount (-4,800 PKR) | Me | A is safer | (not stated yet) |
| Supplier credits (design call, final) | Kept Option A after the challenge, adding that the credits table tracks how much of each credit is used and how much is still available | Me | It keeps invoices and credits separate and allows unused credits to be carried forward to future invoices | (not stated) |
| How the tables record short deliveries (design call) | Option A (chosen): store billed (11), received (7) and missing (4) quantities against the original invoice and update received when the rest arrives. Option B: mark the whole invoice received or rejected and handle missing cartons as a new delivery record | Me | It keeps track of how many cartons were ordered, arrived and are still missing, and a later delivery updates the same invoice without another invoice or losing the delivery history | (not stated) |
| Short deliveries (design call, final) | Kept Option A after the challenge, adding a separate delivery history table that records each delivery, its quantity and date | Me | Monday's 7 and Friday's 4 cartons stay recorded separately, so we can prove when each delivery arrived | (not stated) |
| Duplicate invoices (design call) | Option A: the database automatically blocks invoices that look like duplicates using supplier, order, item and amount. Option B (chosen, after first picking A): the database allows both to be saved and the worker flags possible duplicates for a human to review before payment | Me | The database should not reject invoices just because they look similar, because a supplier may genuinely send two invoices for separate deliveries from the same order | (not stated) |
| Duplicate invoices (design call, final) | Kept Option B. The worker compares the quantity in the delivery history with the quantity billed, and checks whether the second invoice matches a separate delivery or repeats one already invoiced | Me | It tells a real second bill apart from a copy before a person reviews it | (not stated) |
| Time limits after moving to the connector (31 December 2026) | 90 s per model call and 300 s for the run, in place of the step 02 limits of 60 s and 180 s | Me | (not stated yet) | (not stated yet) |
| Time limits (final) | Kept 90 s per call and 300 s per run. When there are many more invoices, the worker should batch them into smaller runs (not built yet) | Me | Smaller runs rather than ever longer limits | (not stated yet) |
| An invoice that passes the match rule but has an unused credit (31 December 2026) | Verdict: needs a person. The credit stays in the credits table and carries forward (wording from an AI assistant) | Me | A person should confirm how the credit is applied before the invoice is approved | (not stated yet) |
| An invoice with an unused credit (final) | Only the invoice the credit is recorded against needs a person. The supplier's other invoices follow the normal match rule | Me | The credit stays with the correct invoice, and it avoids unnecessary human reviews | (not stated yet) |

## Reflection

- Learned: I learned how MCP connects a worker to tools and how service identities, permissions and data boundaries keep company data safe. I also learned that tool definitions and consistent business rules matter.
- Hard: The hardest part was fixing the timeout and credit-matching issues. I got through them by checking the actual runs, finding where the results differed and making the rules consistent in the code.
- Next: I want to learn more about secure MCP authentication, tool permissions and handling failures in agent workflows.
