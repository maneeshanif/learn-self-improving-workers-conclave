# Step 03 notes

Model: claude-haiku-5-5
Route: On my own
Hours:

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| How the tables record supplier credits (design call) | Option A (chosen): a separate credits table with a positive amount (4,800 PKR). Option B: the same invoices table with a negative amount (-4,800 PKR) | Me | A is safer | (not stated yet) |
| Supplier credits (design call, final) | Kept Option A after the challenge, adding that the credits table tracks how much of each credit is used and how much is still available | Me | It keeps invoices and credits separate and allows unused credits to be carried forward to future invoices | (not stated) |
| How the tables record short deliveries (design call) | Option A (chosen): store billed (11), received (7) and missing (4) quantities against the original invoice and update received when the rest arrives. Option B: mark the whole invoice received or rejected and handle missing cartons as a new delivery record | Me | It keeps track of how many cartons were ordered, arrived and are still missing, and a later delivery updates the same invoice without another invoice or losing the delivery history | (not stated) |
| Short deliveries (design call, final) | Kept Option A after the challenge, adding a separate delivery history table that records each delivery, its quantity and date | Me | Monday's 7 and Friday's 4 cartons stay recorded separately, so we can prove when each delivery arrived | (not stated) |
