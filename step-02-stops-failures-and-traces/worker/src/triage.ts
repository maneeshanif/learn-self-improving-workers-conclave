import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { MODEL } from "./config.ts";
import { runLoop } from "./loop.ts";
import { SYSTEM } from "./prompt.ts";
import { COMPANIES, createTools } from "./tools.ts";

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

const result = await runLoop({
  client: new Anthropic(),
  tools: createTools(company),
  model: MODEL,
  system: SYSTEM,
  prompt: "Triage the open supplier documents.",
});

for (const t of result.turns) {
  console.log(`turn ${t.turn}: stop_reason=${t.stopReason}, tokens in ${t.input}, out ${t.output}`);
  for (const s of result.spans.filter((span) => span.turn === t.turn)) {
    console.log(`  ${s.ok ? "ok  " : "FAIL"} ${s.tool} ${JSON.stringify(s.input)} ${s.ms} ms`);
  }
}
console.log();
console.log(result.text);
console.log(`\nstatus: ${result.status}`);
console.log(`model: ${MODEL}, tokens in: ${result.usage.input}, out: ${result.usage.output}`);
console.log(`tool calls: ${result.spans.length}, failed: ${result.spans.filter((s) => !s.ok).length}`);
console.log(`request ids: ${result.requestIds.join(", ")}`);
if (result.status !== "done") process.exitCode = 1;
