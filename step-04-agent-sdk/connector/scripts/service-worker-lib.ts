/** The rows that make one service identity: an OAuth client (secret stored hashed) and its company. */
export async function newServiceWorker(orgId: string, resource: string) {
  const random = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const clientId = `ap-worker-${random(12)}`;
  const clientSecret = random(32);
  // Better Auth's default for a stored client secret: SHA-256, base64url without padding.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientSecret));
  const hashed = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const now = new Date().toISOString();
  const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
  const statements = [
    `INSERT INTO "oauthClient" ("id", "clientId", "clientSecret", "name", "redirectUris", "grantTypes", "responseTypes", "scopes", "clientCredentialsScopes", "tokenEndpointAuthMethod", "disabled", "createdAt", "updatedAt") VALUES (${q(clientId)}, ${q(clientId)}, ${q(hashed)}, 'AP worker', '[]', '["client_credentials"]', '[]', '["stockroom:read"]', '["stockroom:read"]', 'client_secret_post', 0, ${q(now)}, ${q(now)})`,
    `INSERT INTO "oauthClientResource" ("id", "clientId", "resourceId", "createdAt") SELECT ${q(clientId)}, ${q(clientId)}, "identifier", ${q(now)} FROM "oauthResource" WHERE "identifier" = ${q(resource)}`,
    `INSERT INTO service_workers (client_id, org_id) VALUES (${q(clientId)}, ${q(orgId)})`,
  ];
  return { clientId, clientSecret, statements };
}
