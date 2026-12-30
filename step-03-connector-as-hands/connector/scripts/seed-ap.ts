// Usage: npm run db:seed:ap -- <orgId> <karachi-foods|lahore-traders> [dev|deploy]
import { readFileSync } from "node:fs";
import pg from "pg";
import { seedAp, type ApData } from "./seed-ap-lib";

const [orgId, company, target = "dev"] = process.argv.slice(2);
const variable = { dev: "OWNER_DEV_URL", deploy: "OWNER_DEPLOY_URL" }[target];
if (!orgId || !variable || !["karachi-foods", "lahore-traders"].includes(company ?? "")) {
  console.error("Usage: npm run db:seed:ap -- <orgId> <karachi-foods|lahore-traders> [dev|deploy]");
  process.exit(1);
}
const connectionString = process.env[variable];
if (!connectionString) {
  console.error(`${variable} is not set. Add it to .dev.vars.`);
  process.exit(1);
}
// Run from the connector folder, as `npm run` does.
const read = (file: string) => JSON.parse(readFileSync(`../worker/data/${company}/${file}.json`, "utf8").toString());
const data: ApData = { suppliers: read("suppliers"), orders: read("purchase-orders"), receipts: read("goods-receipts"), documents: read("invoices") };

const client = new pg.Client({ connectionString });
client.on("error", (error) => console.error("postgres connection error", error));
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
  const counts = await seedAp(client, orgId!, data);
  await client.query("COMMIT");
  console.log(`Seeded ${company} on the ${target} branch:`, counts);
} catch (error) {
  await client.query("ROLLBACK");
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
