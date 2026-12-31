// The person's half of a run: show what was proposed, ask about each invoice, then resume the saved session.
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runAgent } from "./agent.ts";
import { listPending } from "./approvals.ts";
import { LIMITS, MODEL } from "./config.ts";
import { COMPANIES, connectorFor } from "./connector.ts";
import { SYSTEM } from "./prompt.ts";
import { createTools } from "./tools.ts";
import { createTrace } from "./trace.ts";

const { values } = parseArgs({ options: { session: { type: "string" } } });
const waiting = listPending("state");
const pending = values.session ? waiting.find((p) => p.sessionId === values.session) : waiting[0];
const company = COMPANIES.find((c) => c === pending?.company);
if (!pending || !company) {
  console.log("Nothing is waiting for approval.");
  process.exit(values.session ? 1 : 0);
}

console.log(`Run ${pending.sessionId}, ${company}: ${pending.proposals.length} invoices proposed as ready to pay.`);
console.log("Approving records a proposal in approvals.csv. It pays nothing.\n");
const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
const approved: string[] = [];
for (const p of pending.proposals) {
  let answer = "";
  while (answer !== "y" && answer !== "n") {
    process.stdout.write(`${p.invoice_number}  ${p.reason}\n  approve? (y/n) `);
    const next = await lines.next();
    // Input that ends early is no answer: the run stays saved.
    if (next.done) process.exit(1);
    answer = next.value.trim().toLowerCase();
  }
  if (answer === "y") approved.push(p.invoice_number);
}
input.close();

const connector = await connectorFor(company);
const trace = createTrace(company);
const result = await runAgent({
  tools: createTools(),
  connector,
  model: MODEL,
  system: SYSTEM,
  prompt: "",
  limits: LIMITS,
  trace,
  approval: { company, stateDir: "state", csv: "approvals.csv", resume: { pending, approved } },
});
const tracePath = trace.save("traces");
console.log(`\napproved: ${approved.join(", ") || "none"}`);
console.log(`rejected: ${pending.proposals.filter((p) => !approved.includes(p.invoice_number)).map((p) => p.invoice_number).join(", ") || "none"}`);
console.log(`stop reason: ${result.stop}${result.detail ? ` (${result.detail})` : ""}`);
console.log(`cost: first half $${pending.spentUsd.toFixed(6)}, second half $${result.costUsd.toFixed(6)} (SDK estimate for the whole run $${result.sdkCostUsd.toFixed(6)})`);
console.log(`session id: ${result.sessionId}`);
console.log(`request ids: ${result.requestIds.join(", ")}`);
console.log(`trace: ${tracePath}`);
if (result.stop !== "finished") process.exitCode = 1;
