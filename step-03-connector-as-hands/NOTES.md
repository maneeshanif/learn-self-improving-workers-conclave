# Step 03 notes

Model: claude-haiku-5-5
Route: On my own
Hours:

## Decisions

| Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- |
| How the tables record supplier credits (design call) | Option A (chosen): a separate credits table with a positive amount (4,800 PKR). Option B: the same invoices table with a negative amount (-4,800 PKR) | Me | A is safer | (not stated yet) |
| Supplier credits (design call, final) | Kept Option A after the challenge, adding that the credits table tracks how much of each credit is used and how much is still available | Me | It keeps invoices and credits separate and allows unused credits to be carried forward to future invoices | (not stated) |
