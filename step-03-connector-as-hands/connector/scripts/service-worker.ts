// Usage: npm run service -- create <orgId> <karachi-foods|lahore-traders>
//        npm run service -- revoke <clientId>
// Runs against the DEPLOYED sign-in database with your Cloudflare login. The secret goes into ../worker/.env
// (git-ignored) and is never printed.
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { newServiceWorker } from "./service-worker-lib";

function d1(statements: string[]) {
  const file = ".service-worker.sql"; // removed again below; holds only a hash of the secret
  writeFileSync(file, statements.map((s) => `${s};`).join("\n"));
  try {
    const run = spawnSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "AUTH_DB", "--remote", "--yes", "--file", file], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`${run.stdout}\n${run.stderr}`.trim());
  } finally {
    rmSync(file, { force: true });
  }
}

const [command, id, company] = process.argv.slice(2);
const resource = `${JSON.parse(readFileSync("wrangler.jsonc", "utf8").match(/"BETTER_AUTH_URL": ("[^"]+")/)![1]!)}/mcp`;

if (command === "create" && /^[0-9a-f-]{36}$/.test(id ?? "") && ["karachi-foods", "lahore-traders"].includes(company ?? "")) {
  const worker = await newServiceWorker(id!, resource);
  d1(worker.statements);
  const name = company!.toUpperCase().replace("-", "_");
  appendFileSync("../worker/.env", `\nAP_${name}_CLIENT_ID=${worker.clientId}\nAP_${name}_CLIENT_SECRET=${worker.clientSecret}\n`);
  console.log(`Created ${worker.clientId} for ${company}. Its secret is in step-03-connector-as-hands/worker/.env.`);
} else if (command === "revoke" && /^ap-worker-[A-Za-z0-9_-]+$/.test(id ?? "")) {
  d1([`UPDATE service_workers SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE client_id = '${id}'`, `UPDATE "oauthClient" SET "disabled" = 1 WHERE "clientId" = '${id}'`]);
  console.log(`Revoked ${id}.`);
} else {
  console.error("Usage: npm run service -- create <orgId> <karachi-foods|lahore-traders> | revoke <clientId>");
  process.exit(1);
}
