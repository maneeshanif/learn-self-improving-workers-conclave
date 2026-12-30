import type { JWTPayload } from "jose";
import { DATABASE_BINDINGS, NoAccessError, SHARED_BINDING, type DatabaseBinding, type Tenant } from "./tenant";

/** The only tools a service identity is given. Everything else is never registered on its server. */
export const SERVICE_TOOLS: ReadonlySet<string> = new Set(["list_open_invoices", "get_invoice", "get_purchase_order", "get_goods_receipt"]);

/** A client-credentials token has no person behind it, so Better Auth puts the client's own id in `sub`. */
export function isServiceToken(claims: JWTPayload): boolean {
  return typeof claims.sub === "string" && claims.sub === claims.azp;
}

/**
 * The company of a service identity comes from our own service_workers row, never from the request. Read on every
 * call, so revoking a worker stops a token that was already issued.
 */
export async function resolveServiceTenant(db: D1Database, claims: JWTPayload, requestId: string = crypto.randomUUID()): Promise<Tenant> {
  const clientId = typeof claims.sub === "string" ? claims.sub : "";
  const row = await db
    .prepare(
      `SELECT s.org_id AS org_id, t.tier AS tier, t.db_binding AS db_binding
         FROM service_workers s LEFT JOIN tenants t ON t.org_id = s.org_id
        WHERE s.client_id = ?1 AND s.revoked_at IS NULL`,
    )
    .bind(clientId)
    .first<{ org_id: string; tier: string | null; db_binding: string | null }>();
  if (!row) throw new NoAccessError("This service identity is unknown or has been revoked.");
  const tier = row.tier === "enterprise" ? "enterprise" : "shared";
  const dbBinding = (row.db_binding ?? SHARED_BINDING) as DatabaseBinding;
  if (!DATABASE_BINDINGS.includes(dbBinding) || (tier === "shared") !== (dbBinding === SHARED_BINDING)) {
    throw new NoAccessError("This company's database is not set up correctly.");
  }
  return { userId: clientId, orgId: row.org_id, role: "member", tier, email: "", dbBinding, requestId, service: true };
}
