// allow, deny, approve and reject, on the real SDK against the pretend Model API and connector: it costs nothing.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { listHeld, listPending, recheck } from "../src/approvals.ts";
import { LIMITS } from "../src/config.ts";
import { READ_TOOLS } from "../src/connector.ts";
import { createTools } from "../src/tools.ts";
import { type Block, fakeConnector, fakeModel } from "./fakes.ts";

const number = "KF-INV-3001";
const use = (id: string, name: string, input: object): Block => ({ type: "tool_use", id, name, input });
const reads = [
  use("t1", "mcp__stockroom__list_open_invoices", {}),
  use("t2", "mcp__stockroom__get_invoice", { invoice_number: number }),
  use("t3", "mcp__stockroom__get_purchase_order", { po_ref: "KF-PO-1001" }),
  use("t4", "mcp__stockroom__get_goods_receipt", { po_ref: "KF-PO-1001" }),
];
const record = use("t5", "mcp__worker__record_verdict", { invoice_number: number, verdict: "match", reason: "=qty 17, price 7200" });
const propose = use("t6", "mcp__worker__propose_ready_to_pay", { invoice_numbers: [number] });

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((c) => c()));

async function world(replies: Block[][], price = 7200) {
  const dir = mkdtempSync(join(tmpdir(), "lsiw-approval-"));
  const model = await fakeModel(replies);
  const connector = await fakeConnector([...READ_TOOLS], (name) =>
    name === "list_open_invoices" ? { invoices: [{ invoice_number: number, po_ref: "KF-PO-1001" }], unused_credits: [], next_cursor: null }
    : name === "get_invoice" ? { invoice_number: number, lines: [{ product: "Rice", quantity: 17, unit_price: price }] }
    : name === "get_purchase_order" ? { po_ref: "KF-PO-1001", lines: [{ product: "Rice", quantity: 17, unit_cost: 7200 }] }
    : { po_ref: "KF-PO-1001", totals: [{ product: "Rice", received: 17, billed: 17 }], invoices_billing_this_order: [number] });
  closers.push(model.close, connector.close, () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const approval = { company: "karachi-foods", stateDir: join(dir, "state"), csv: join(dir, "approvals.csv") };
  const go = (approved?: string[]) =>
    runAgent({
      tools: createTools(),
      connector: { url: connector.url, token: "test-token" },
      model: "claude-haiku-5-5",
      system: "SYSTEM",
      prompt: "Triage.",
      limits: { ...LIMITS, maxCostUsd: 1 },
      env: { ...process.env, ANTHROPIC_API_KEY: "sk-fake", ANTHROPIC_BASE_URL: model.url },
      approval: approved ? { ...approval, resume: { pending: listPending(approval.stateDir)[0]!, approved } } : approval,
    });
  const lastResult = () => JSON.stringify(model.sent.at(-1)?.messages);
  return { go, approval, model, lastResult };
}

describe("propose_ready_to_pay", { timeout: 120_000 }, () => {
  it("allows a full match through to a person: the run stops and is saved, with nothing written", async () => {
    const { go, approval, model } = await world([reads, [record], [propose]]);
    const result = await go();
    expect(result).toMatchObject({ stop: "awaiting_approval", detail: "" });
    expect(model.sent).toHaveLength(3);
    expect(listPending(approval.stateDir)[0]?.proposals).toEqual([{ invoice_number: number, reason: "=qty 17, price 7200" }]);
    expect(existsSync(approval.csv)).toBe(false);
  });

  it("denies an invoice that is not a full match, even when the model's verdict says match", async () => {
    const { go, approval, lastResult } = await world([reads, [record], [propose]], 7776);
    const result = await go();
    expect(result.stop).toBe("finished");
    expect(lastResult()).toContain("more than 2% from the order");
    expect(listPending(approval.stateDir)).toEqual([]);
    expect(existsSync(approval.csv)).toBe(false);
  });

  it("writes the row only after approval, in a resumed run", async () => {
    const { go, approval, lastResult, model } = await world([reads, [record], [propose]]);
    const first = await go();
    const second = await go([number]);
    expect(second).toMatchObject({ stop: "finished", detail: "", sessionId: first.sessionId });
    const rows = readFileSync(approval.csv, "utf8").trim().split("\n");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain(`"${number}","karachi-foods","'=qty 17, price 7200","${first.sessionId}",`);
    expect(lastResult()).toContain("recorded");
    // The SDK carries the first half's cost into a resumed session, so the limit must not be lowered again.
    expect(JSON.stringify(model.sent.at(-1)?.messages.at(-1))).toContain("/$1;");
    expect(listPending(approval.stateDir)).toEqual([]);
  });

  it("writes nothing when the person rejects, and tells the model", async () => {
    const { go, approval, lastResult } = await world([reads, [record], [propose]]);
    await go();
    const second = await go([]);
    expect(second.stop).toBe("finished");
    expect(lastResult()).toContain("rejected every proposal");
    expect(existsSync(approval.csv)).toBe(false);
  });

  it("holds the whole run when one verdict has no evidence, and releases it only after a person's fix passes", async () => {
    const unread = reads.filter((b) => b.type === "tool_use" && !b.name.endsWith("get_invoice"));
    const { go, approval } = await world([unread, [record], [{ type: "text", text: "done" }]]);
    const result = await go();
    expect(result.stop).toBe("held");
    expect(result.failures).toEqual([{ invoice: number, why: expect.stringContaining("were not all read") }]);
    expect(listPending(approval.stateDir)).toEqual([]);
    const held = listHeld(approval.stateDir)[0]!;
    expect(held.snapshot.verdicts).toHaveLength(1);
    expect(recheck(approval.stateDir, held)).toHaveLength(1);
    held.snapshot.verdicts[0] = { ...held.snapshot.verdicts[0]!, verdict: "needs_person" };
    expect(recheck(approval.stateDir, held)).toEqual([]);
    expect(listHeld(approval.stateDir)).toEqual([]);
  });
});
