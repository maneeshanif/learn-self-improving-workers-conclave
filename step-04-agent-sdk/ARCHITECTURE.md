# Architecture: Stockroom's AP desk worker (step 04)

## Who calls whom

```mermaid
flowchart LR
  W[Worker] -->|asks for the triage| M[Model API]
  W -->|runs a tool| C[Connector]
  C -->|reads one company's records| N[(Neon)]
  W -->|saves results and held runs| F[(Local files)]
  W -->|asks for approval, or reports a held run| P[Stockroom owner]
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
- Review: No triage goes for approval until the worker's acceptance check passes. (suggested by an AI assistant)

## Tool calls

Claude wrote this table at my request. It is not my own wording.

| Tool | Who makes the call | Whose account it uses | What leaves your side |
| --- | --- | --- | --- |
| list_open_invoices | Worker | Karachi Foods AP worker's service token | The service token and the tool's name, sent only to the connector. Its result (invoice headers and the unused credit) goes to Model API in the next request |
| get_invoice | Worker | The same token | The same token, sent only to the connector. Its result (one invoice with its lines and credits) goes to Model API in the next request |
| get_purchase_order | Worker | The same token | The same token, sent only to the connector. Its result (ordered quantities and costs) goes to Model API in the next request |
| get_goods_receipt | Worker | The same token | The same token, sent only to the connector. Its result (deliveries, billed totals) goes to Model API in the next request |

Every request to Model API carries the Anthropic API key, the system prompt, the task message and the definitions of the tools. The connector's token goes only from the worker (and the SDK's process, which the worker starts) to the connector: Model API never receives it. The model only chooses the tool and its arguments, and the connector's results reach the worker before they reach Model API.
