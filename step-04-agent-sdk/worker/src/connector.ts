import { CONNECTOR_URL } from "./config.ts";

export const COMPANIES = ["karachi-foods", "lahore-traders"] as const;
export type Company = (typeof COMPANIES)[number];

/** The only tools the model may use on the connector. The connector enforces the same list for this identity. */
export const READ_TOOLS = ["list_open_invoices", "get_invoice", "get_purchase_order", "get_goods_receipt"] as const;

export type Connector = { url: string; token: string };

/**
 * Signs in as the chosen company's service identity. The company is picked here, by the command line: each has its own
 * credential in worker/.env, and no tool call ever carries a company.
 */
export async function connectorFor(company: Company, env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): Promise<Connector> {
  const prefix = `AP_${company.toUpperCase().replace("-", "_")}`;
  const client_id = env[`${prefix}_CLIENT_ID`];
  const client_secret = env[`${prefix}_CLIENT_SECRET`];
  if (!client_id || !client_secret) throw new Error(`${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET are not set in worker/.env.`);
  const url = `${CONNECTOR_URL}/mcp`;
  const response = await fetcher(`${CONNECTOR_URL}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", resource: url, client_id, client_secret }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!body.access_token) throw new Error(`The connector refused the sign-in for ${company}: ${response.status} ${body.error ?? ""}`);
  return { url, token: body.access_token };
}
