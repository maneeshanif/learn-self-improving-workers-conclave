import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAp, type ApData } from "../scripts/seed-ap-lib";
import { newServiceWorker } from "../scripts/service-worker-lib";
import kSuppliers from "../../worker/data/karachi-foods/suppliers.json";
import kOrders from "../../worker/data/karachi-foods/purchase-orders.json";
import kReceipts from "../../worker/data/karachi-foods/goods-receipts.json";
import kDocuments from "../../worker/data/karachi-foods/invoices.json";
import lSuppliers from "../../worker/data/lahore-traders/suppliers.json";
import lOrders from "../../worker/data/lahore-traders/purchase-orders.json";
import lReceipts from "../../worker/data/lahore-traders/goods-receipts.json";
import lDocuments from "../../worker/data/lahore-traders/invoices.json";
import pg from "pg";
import { MCP_URL, callTool, persona, readResult, rpc, textOf, type Persona } from "./helpers";

async function seed(orgId: string, data: ApData) {
  const client = new pg.Client({ connectionString: (env as unknown as { OWNER_DATABASE_URL: string }).OWNER_DATABASE_URL });
  client.on("error", () => {});
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    await seedAp(client, orgId, data);
    await client.query("COMMIT");
  } finally {
    await client.end().catch(() => {});
  }
}

const tokenRequest = (fields: Record<string, string>) =>
  exports.default.fetch(
    new Request("https://example.com/api/auth/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", resource: MCP_URL, ...fields }).toString(),
    }),
  );

async function worker(orgId: string) {
  const { clientId, clientSecret, statements } = await newServiceWorker(orgId, MCP_URL);
  await env.AUTH_DB.batch(statements.map((s) => env.AUTH_DB.prepare(s)));
  const response = await tokenRequest({ client_id: clientId, client_secret: clientSecret });
  const body = (await response.json()) as { access_token?: string; refresh_token?: string };
  expect(body.access_token, JSON.stringify(body)).toBeTruthy();
  return { clientId, clientSecret, token: body.access_token!, refresh: body.refresh_token };
}

let k: Persona;
let l: Persona;
let ap: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  k = await persona("svc-karachi");
  l = await persona("svc-lahore");
  // Better Auth creates its resource row the first time it is asked about the resource.
  await tokenRequest({ client_id: "nobody", client_secret: "nothing" });
  await seed(k.orgId, { suppliers: kSuppliers, orders: kOrders, receipts: kReceipts, documents: kDocuments });
  await seed(l.orgId, { suppliers: lSuppliers, orders: lOrders, receipts: lReceipts, documents: lDocuments });
  ap = await worker(k.orgId);
});

describe("a stolen Karachi Foods worker credential", () => {
  it("lists exactly the four read-only tools", async () => {
    const { result } = await readResult(await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ap.token));
    expect(result.tools.map((t: { name: string }) => t.name).sort()).toEqual(["get_goods_receipt", "get_invoice", "get_purchase_order", "list_open_invoices"]);
    expect(result.tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("reads its own company and never the other", async () => {
    const data = (await callTool(ap.token, "list_open_invoices", { limit: 100 })).structuredContent!;
    expect(data.invoices).toHaveLength(14);
    expect(JSON.stringify(data)).not.toMatch(/LT-/);
    for (const [tool, args] of [["get_invoice", { invoice_number: "LT-INV-3001" }], ["get_purchase_order", { po_ref: "LT-PO-1001" }], ["get_goods_receipt", { po_ref: "LT-PO-1001" }]] as const) {
      expect((await callTool(ap.token, tool, args)).isError).toBe(true);
    }
  });

  it("cannot call a person's tools", async () => {
    for (const name of ["create_purchase_order", "receive_purchase_order", "invite_member", "list_orders", "list_audit_log", "update_company_settings"]) {
      const answer = await readResult(await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } }, ap.token));
      expect(answer.error ?? (answer.result?.isError ? answer.result : undefined), name).toBeTruthy();
    }
  });

  it("gets no refresh token, and cannot widen its scope", async () => {
    expect(ap.refresh).toBeUndefined();
    const wider = await tokenRequest({ client_id: ap.clientId, client_secret: ap.clientSecret, scope: "stockroom:write" });
    expect(wider.ok).toBe(false);
  });

  it("leaves a person's own sign-in as it was", async () => {
    const { result } = await readResult(await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, k.token));
    expect(result.tools.length).toBeGreaterThan(20);
  });

  it("is audited under the worker's own id", async () => {
    const client = new pg.Client({ connectionString: (env as unknown as { OWNER_DATABASE_URL: string }).OWNER_DATABASE_URL });
    client.on("error", () => {});
    await client.connect();
    try {
      const { rows } = await client.query("SELECT DISTINCT org_id FROM audit_log WHERE user_id = $1", [ap.clientId]);
      expect(rows).toEqual([{ org_id: k.orgId }]);
    } finally {
      await client.end().catch(() => {});
    }
  });

  it("stops working when revoked, also for a token already issued, and leaves other workers alone", async () => {
    const other = await worker(l.orgId);
    await env.AUTH_DB.prepare("UPDATE service_workers SET revoked_at = '2026-01-01' WHERE client_id = ?1").bind(ap.clientId).run();
    const refused = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ap.token);
    expect(refused.status).toBe(403);
    expect(textOf(await callTool(other.token, "list_open_invoices", {}))).toMatch(/LT-/);
  });
});
