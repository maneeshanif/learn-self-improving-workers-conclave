// What a paused run leaves on disk, and the proposals file. Nothing here pays anything.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Verdict } from "./tools.ts";

export const ProposalInput = z.strictObject({
  invoice_numbers: z.array(z.string()).min(1).describe("Every invoice to propose, all in one call"),
});

const Line = z.object({ product: z.string(), quantity: z.number(), price: z.number() });
/** What the worker had read and decided when it stopped, so the resumed run checks against the same facts. */
export const Snapshot = z.object({
  open: z.array(z.tuple([z.string(), z.string().nullable()])),
  lookedUp: z.array(z.string()),
  credited: z.array(z.string()),
  verdicts: z.array(Verdict),
  invoices: z.array(z.tuple([z.string(), z.array(Line)])),
  orders: z.array(z.tuple([z.string(), z.array(Line)])),
  receipts: z.array(z.tuple([z.string(), z.object({ totals: z.array(z.object({ product: z.string(), received: z.number(), billed: z.number() })), bills: z.array(z.string()) })])),
  listComplete: z.boolean(),
});
export type Snapshot = z.infer<typeof Snapshot>;

export const Pending = z.strictObject({
  sessionId: z.string().regex(/^[\w-]+$/),
  company: z.string(),
  proposals: z.array(z.object({ invoice_number: z.string(), reason: z.string() })),
  spentUsd: z.number(),
  snapshot: Snapshot,
});
export type Pending = z.infer<typeof Pending>;

const pendingDir = (stateDir: string) => join(stateDir, "pending");
const pendingPath = (stateDir: string, sessionId: string) => join(pendingDir(stateDir), `${sessionId}.json`);

export function savePending(stateDir: string, pending: Pending): void {
  mkdirSync(pendingDir(stateDir), { recursive: true });
  writeFileSync(pendingPath(stateDir, pending.sessionId), JSON.stringify(Pending.parse(pending), null, 2));
}

export const removePending = (stateDir: string, sessionId: string) => rmSync(pendingPath(stateDir, sessionId), { force: true });

/** Oldest first. */
export function listPending(stateDir: string): Pending[] {
  if (!existsSync(pendingDir(stateDir))) return [];
  return readdirSync(pendingDir(stateDir))
    .map((name) => join(pendingDir(stateDir), name))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
    .map((path) => Pending.parse(JSON.parse(readFileSync(path, "utf8"))));
}

// A reason is model text shaped by supplier paper: a spreadsheet must not run it as a formula.
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""').replace(/[\r\n]+/g, " ")}"`;

/** One row per approved proposal. A row already written for this run is not written twice. */
export function appendProposals(csv: string, company: string, runId: string, rows: { invoice_number: string; reason: string }[]): void {
  if (!existsSync(csv)) writeFileSync(csv, "invoice,company,reason,run_id,time\n");
  const written = readFileSync(csv, "utf8");
  for (const row of rows) {
    const key = `${cell(row.invoice_number)},${cell(company)},`;
    if (written.split("\n").some((line) => line.startsWith(key) && line.includes(`,${cell(runId)},`))) continue;
    appendFileSync(csv, `${key}${cell(row.reason)},${cell(runId)},${cell(new Date().toISOString())}\n`);
  }
}
