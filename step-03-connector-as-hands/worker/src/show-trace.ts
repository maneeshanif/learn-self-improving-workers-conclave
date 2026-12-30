// A small local viewer: prints a saved trace as a tree, one line per span.
import { readFileSync, readdirSync } from "node:fs";

const file = process.argv[2] ?? readdirSync("traces").sort().map((f) => `traces/${f}`).at(-1);
if (!file) throw new Error("No trace file. Run the triage first.");

type Attribute = { key: string; value: Record<string, unknown> };
type OtlpSpan = { name: string; parentSpanId?: string; startTimeUnixNano: string; endTimeUnixNano: string; attributes: Attribute[]; status: { code: number } };
const spans: OtlpSpan[] = JSON.parse(readFileSync(file, "utf8")).resourceSpans.flatMap(
  (r: { scopeSpans: { spans: OtlpSpan[] }[] }) => r.scopeSpans.flatMap((s) => s.spans),
);
spans.sort((a, b) => Number(BigInt(a.startTimeUnixNano) - BigInt(b.startTimeUnixNano)));
for (const s of spans) {
  const get = (key: string) => Object.values(s.attributes.find((a) => a.key === key)?.value ?? {})[0];
  const ms = Number((BigInt(s.endTimeUnixNano) - BigInt(s.startTimeUnixNano)) / 1_000_000n);
  const cost = get("lsiw.cost_usd");
  const extra = [get("lsiw.input"), cost === undefined ? undefined : `$${Number(cost).toFixed(6)}`, get("lsiw.request_id"), get("lsiw.stop_reason")];
  const took = get("lsiw.where") === "connector" ? "on the connector (time not reported)" : `${ms} ms`;
  console.log(`${s.parentSpanId ? "  " : ""}${s.status.code === 2 ? "FAIL " : ""}${s.name}  ${took}  ${extra.filter(Boolean).join("  ")}`);
}
