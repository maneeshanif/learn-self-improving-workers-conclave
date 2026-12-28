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
