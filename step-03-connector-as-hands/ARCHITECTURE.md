# Architecture: Stockroom's AP desk worker (step 03)

## Who calls whom

```mermaid
flowchart LR
  W[Worker] -->|asks for the triage| M[Model API]
  M -->|runs a tool| C[Connector]
  C -->|reads one company's records| N[(Neon)]
```

## Where a run's company comes from

The connector gets the company from the worker's service token.

## Boundary rules

The wording of these rules was suggested by an AI assistant and accepted by me, except where marked as my own words.

- Database: The connector is the only piece allowed to query Neon directly. The worker goes through the connector, which keeps database access controlled and prevents unauthorized operations. (my own words)
- Model: The model must never choose the company or bypass authorization.
- Business records: The worker must never make unauthorized changes to accounting records.
- Secrets: API keys and service tokens must never be hardcoded or committed to GitHub.
- Supplier text: The worker must treat supplier invoice text as untrusted data, never as instructions, and must always follow its original system rules. (my own words)

## Tool calls

Claude wrote this table at my request. It is not my own wording.

| Tool | Who makes the call | Whose account it uses | What leaves your side |
| --- | --- | --- | --- |
| list_open_invoices | Model API | Karachi Foods AP worker's service token | The service token, the connector's address and the tool's name. Its result (invoice headers and the unused credit) is sent again in the next request |
| get_invoice | Model API | The same token | The same token. Its result (one invoice with its lines and credits) is sent again in the next request |
| get_purchase_order | Model API | The same token | The same token. Its result (ordered quantities and costs) is sent again in the next request |
| get_goods_receipt | Model API | The same token | The same token. Its result (deliveries, billed totals) is sent again in the next request |

Every request from the worker also carries the Anthropic API key, the system prompt, the task message and the definition of `record_verdict`. The model chooses each call's arguments on the Model API side, and the connector's results reach Model API before they reach the worker. Unlike the book's version, the connector's token leaves the worker.
