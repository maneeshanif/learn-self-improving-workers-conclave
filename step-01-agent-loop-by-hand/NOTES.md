# Step 01 notes

Model: claude-haiku-5-5
Route: On my own
Hours: total about 3

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| What counts as a match (design call) | Option A: strict exact match. Match only when PO qty == invoice qty, PO unitPrice == invoice unitPrice, and GRN qtyReceived == invoice qty. Cost: simple, no wrong auto-matches, but KF-INV-3004 (+8% price), KF-INV-3009 (short shipment), KF-INV-3107 (duplicate), and KF-WS-17 (credit slip) all go to a person even when a quick check could settle them.<br><br>Option B (chosen): auto-match when invoice unit price is within 2% of the PO unit price AND invoice quantity exactly matches the goods receipt. Flag anything outside that band, plus duplicates and credit slips on supplier forms, for a person. Cost: two numbers to defend and test, plus a per-supplier running cap to catch repeated small overcharges.<br><br>Option C: person decides everything. Cost: no wrong auto-matches but no scaling and nothing for the worker to learn from. | Me | A few rupees off on a big invoice is not worth stopping work over, but a short shipment or a duplicate bill is. The 2% band catches KF-INV-3004 at +8% while letting small rounding differences pass; exact quantity catches KF-INV-3009. | If a supplier repeatedly invoices just under 2% above PO on every bill, the per-invoice rule misses it, so I'd add a per-supplier running cap (around 500 PKR per month). |
| What counts as a match (design call, final, 29 Dec 2026) | Changed from Option B after the challenge: comparing billed with received only would pay for over-delivered goods, and comparing billed with ordered only would pay for goods never received | Me | Match only when the unit price is within 2% of the PO price, and invoice quantity equals both the PO quantity and the received quantity. Duplicates and credit slips go to a person | Add a per-supplier cap (about 500 PKR a month) if suppliers start abusing the 2% band |
| Model for the runs | (none) | Me | Haiku, to keep spend low | A verdict Haiku gets wrong that a larger model gets right |
| Three read-only tools, company fixed from the command line | (none) | Rail | The model must never choose which company it reads | Never |
| Who applies the match rule | The model, from the prompt; code | Claude's suggestion I accepted | Matches the step's loop design | Any wrong verdict or wrong arithmetic in a run |
| Turn limit of 20 | No limit until Step 02; a simple limit now | Claude's suggestion I accepted | A loop must not run forever | Step 02 adds cost and time limits |

## Practice questions

Practice: 10 of 13 (1 B, 4 D, 6 C), 29 December 2026
Missed: 1 (Domain 1, to re-read 27.1), 4 (Domain 8, to re-read 21.2), 6 (Domain 2, to re-read 21.3)

| Missed | Mine | Key | Domain and objective | To re-read |
| --- | --- | --- | --- | --- |
| 1 | B | C | Domain 1, Architecture and Runtime Selection | 27.1 Workflow or agent |
| 4 | D | C | Domain 8, Tool Design and Response Shaping | 21.2 How do I describe a tool to the model? |
| 6 | C | B | Domain 2, Messages API Mechanics | 21.3 How does my code know why the model stopped? |

## Reflection

**What I learned:** I learned how an agent loop manages tool calls, conversation history and different stopping conditions.

**What was hard, and how I got past it:** Understanding how to handle multiple tool calls and stop reasons was challenging, but tracing the two runs helped me understand the flow.

**What I will learn next on my own:** I want to learn more about handling edge cases, validating tool inputs and making agent loops more reliable.

## Where the loop makes its three decisions (`worker/src/loop.ts`)

**Which tools run:** The available tools are decided by tools.definitions, which are passed into the API request. The model decides which tools to call, and the code executes them through tools.run().

**What is kept:** The complete conversation is kept in the messages array. After every turn, the assistant's full response, including tool calls, is added, followed by the tool results. This array is sent again with the next API request.

**When it stops:** The loop can end in five ways:

- end_turn: The model has finished, so status is done.
- max_tokens: The output limit is reached, so status is incomplete.
- model_context_window_exceeded: The context limit is reached, so status is incomplete.
- refusal: The model refuses, so status is refused.
- turn_limit: The maximum number of turns is reached.

An unexpected stop reason throws an error.
