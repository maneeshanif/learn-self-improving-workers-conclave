import { parseArgs } from "node:util";
import { runAgent } from "./agent.ts";
import { heldPath, listPending } from "./approvals.ts";
import { LIMITS, MODEL, PRICES } from "./config.ts";
import { COMPANIES, connectorFor } from "./connector.ts";
import { SYSTEM } from "./prompt.ts";
import { createTools } from "./tools.ts";
import { createTrace } from "./trace.ts";

const { values } = parseArgs({ options: { company: { type: "string" } } });
const company = COMPANIES.find((c) => c === values.company);

if (!company) {
  console.error(`Usage: npm run triage -- --company <${COMPANIES.join("|")}>`);
  process.exit(1);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set. Put it in the .env file at the repository root.");
  process.exit(1);
}

const tools = createTools();
const connector = await connectorFor(company);
const trace = createTrace(company);
const result = await runAgent({
  tools,
  connector,
  model: MODEL,
  system: SYSTEM,
  prompt: "Triage the open supplier documents.",
  limits: LIMITS,
  trace,
  approval: { company, stateDir: "state", csv: "approvals.csv" },
});
const tracePath = trace.save("traces");
const { checked, unchecked, listComplete } = tools.report();
const complete = (result.stop === "finished" || result.stop === "awaiting_approval") && listComplete && unchecked.length === 0;

for (const t of result.turns) {
  console.log(`turn ${t.turn}: stop_reason=${t.stopReason}, in ${t.input}, cache write ${t.cacheWrite}, cache read ${t.cacheRead}, out ${t.output}, $${t.costUsd.toFixed(6)}`);
}
console.log();
if (!complete) {
  if (!listComplete) console.log("WARNING: the list of open documents was not read to the end.");
  console.log("WARNING: INCOMPLETE RUN. Only the documents listed below as checked were checked.");
}
console.log(`checked: ${checked.length}, not checked: ${unchecked.length}`);
for (const v of checked) console.log(`  ${v.invoice_number}  ${v.verdict}  ${v.reason}`);
for (const n of unchecked) console.log(`  ${n}  NOT CHECKED (left for a separate run)`);
const count = (verdict: string) => checked.filter((v) => v.verdict === verdict).length;
console.log(`\nmatch: ${count("match")}, mismatch: ${count("mismatch")}, needs a person: ${count("needs_person")}`);

console.log(`\ntrigger: npm run triage, company: ${company}, date: ${new Date().toISOString()}`);
console.log(`stop reason: ${result.stop}${result.detail ? ` (${result.detail})` : ""}`);
console.log(`model: ${MODEL}, cost: $${result.costUsd.toFixed(6)} (prices checked ${PRICES.checked}), SDK estimate: $${result.sdkCostUsd.toFixed(6)}`);
console.log(`session id: ${result.sessionId}`);
console.log(`tool calls: ${result.spans.length}, failed: ${result.spans.filter((s) => !s.ok).length}`);
console.log(`run on the connector: ${result.spans.filter((s) => s.where === "connector").length}, in the worker: ${result.spans.filter((s) => s.where === "worker").length}`);
const names = [...new Set(result.spans.map((s) => s.tool))];
console.log(`tools called: ${names.map((n) => `${n} x${result.spans.filter((s) => s.tool === n).length}`).join(", ")}`);
console.log(`request ids: ${result.requestIds.join(", ")}`);
console.log(`trace: ${tracePath}`);
if (result.stop === "held") {
  console.log(`\nALERT FOR THE STOCKROOM OWNER: this ${company} triage is HELD. Nothing goes for approval.`);
  for (const f of result.failures ?? []) console.log(`  ${f.invoice ?? "the whole run"}: ${f.why}`);
  console.log(`All results are saved in ${heldPath("state", result.sessionId)}. After reviewing it, run: npm run check`);
  console.log("(This alert only prints here: no message is sent.)");
  process.exitCode = 1;
}
if (result.stop === "awaiting_approval") {
  const pending = listPending("state").find((p) => p.sessionId === result.sessionId);
  console.log(`\nWAITING FOR YOUR APPROVAL. Proposed as ready to pay (nothing is paid):`);
  for (const p of pending?.proposals ?? []) console.log(`  ${p.invoice_number}  ${p.reason}`);
  console.log("The run is saved. Answer when you like with: npm run approve");
}
if (!complete) process.exitCode = 1;
