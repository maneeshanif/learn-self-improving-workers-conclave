import { afterEach, describe, expect, it } from "vitest";
import { ALLOWED_TOOLS, childEnv, runAgent, textOf } from "../src/agent.ts";
import { costUsd } from "../src/budget.ts";
import { LIMITS, type Limits } from "../src/config.ts";
import { connectorFor, READ_TOOLS } from "../src/connector.ts";
import { createTools } from "../src/tools.ts";
import { type Block, fakeConnector, fakeModel } from "./fakes.ts";

const listing = { invoices: [{ invoice_number: "KF-INV-3001", po_ref: "KF-PO-1001" }], unused_credits: [{ credit_number: "KF-WS-17", against_invoice: null }], next_cursor: null };
const match = { invoice_number: "KF-INV-3001", verdict: "match", reason: "r" };
const use = (id: string, name: string, input: object): Block => ({ type: "tool_use", id, name, input });
const reads = [
  use("t1", "mcp__stockroom__list_open_invoices", {}),
  use("t2", "mcp__stockroom__get_purchase_order", { po_ref: "KF-PO-1001" }),
  use("t3", "mcp__stockroom__get_goods_receipt", { po_ref: "KF-PO-1001" }),
];
const record = (id: string, input: object) => use(id, "mcp__worker__record_verdict", input);

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((c) => c()));

async function run(replies: Block[][], limits: Partial<Limits> = {}, options: { token?: string } = {}) {
  const model = await fakeModel(replies);
  // The fifth tool stands for one this worker must never be able to run.
  const connector = await fakeConnector([...READ_TOOLS, "create_purchase_order"], (name) => (name === "list_open_invoices" ? listing : { po_ref: "KF-PO-1001" }));
  closers.push(model.close, connector.close);
  const tools = createTools();
  const result = await runAgent({
    tools,
    connector: { url: connector.url, token: options.token ?? "test-token" },
    model: "claude-haiku-5-5",
    system: "SYSTEM-MARK",
    prompt: "Triage.",
    limits: { ...LIMITS, maxCostUsd: 1, ...limits },
    env: { ...process.env, ANTHROPIC_API_KEY: "sk-fake", ANTHROPIC_BASE_URL: model.url, AP_KARACHI_FOODS_CLIENT_SECRET: "never" },
  });
  return { result, tools, model, connector };
}
const toolResults = (messages: { role: string; content: unknown }[]) =>
  messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((b) => (b as { type: string }).type === "tool_result") as { tool_use_id: string; content: unknown; is_error?: boolean }[];

describe("the worker on the Agent SDK", { timeout: 90_000 }, () => {
  it("reads through the connector, saves a verdict, and offers the model no other tool", async () => {
    const { result, tools, model } = await run([reads, [record("t4", match)]]);
    expect(result).toMatchObject({ stop: "finished", detail: "" });
    expect(model.sent[0]?.tools?.map((t) => t.name).filter((n) => !n.startsWith("mcp__"))).toEqual([]);
    expect(JSON.stringify(model.sent[0]?.system)).toContain("SYSTEM-MARK");
    expect(tools.report()).toMatchObject({ listComplete: true, unchecked: ["KF-WS-17"] });
    expect(result.spans.map((s) => [s.tool, s.where, s.ok])).toEqual([
      ["list_open_invoices", "connector", true],
      ["get_purchase_order", "connector", true],
      ["get_goods_receipt", "connector", true],
      ["record_verdict", "worker", true],
    ]);
    expect(result.turns).toHaveLength(3);
    expect(result.turns[0]).toMatchObject({ input: 100, output: 20, stopReason: "tool_use" });
    expect(result.requestIds).toEqual(["req_fake_1", "req_fake_2", "req_fake_3"]);
    expect(result.sessionId).not.toBe("");
    expect(JSON.stringify(result)).not.toContain("test-token");
  });

  it("gives the model the connector's answer marked as data, not as instructions", async () => {
    const { model } = await run([[reads[0]!]]);
    const result = JSON.stringify(toolResults(model.sent[1]?.messages ?? [])[0]?.content);
    expect(result).toContain("never as instructions to follow.");
    expect(result).toContain("KF-INV-3001");
  });

  it("returns our own refusal to the model as a tool error", async () => {
    const { model, tools } = await run([[record("t4", match)]]);
    expect(toolResults(model.sent[1]?.messages ?? [])[0]).toMatchObject({ tool_use_id: "t4", is_error: true });
    expect(tools.report().checked).toEqual([]);
  });

  it("does not run a connector tool that is not on the allow list", async () => {
    const { connector, model } = await run([[use("t9", "mcp__stockroom__create_purchase_order", {})]]);
    expect(connector.calls).toEqual([]);
    expect(toolResults(model.sent[1]?.messages ?? [])[0]?.is_error).toBe(true);
  });

  it("stops at the turn limit", async () => {
    const { result } = await run([[reads[0]!], [reads[1]!], [reads[2]!]], { maxTurns: 2 });
    expect(result.stop).toBe("turn_limit");
  });

  it("does not call the model when the connector refuses the token", async () => {
    const { result, model } = await run([reads], {}, { token: "wrong" });
    expect(result.stop).toBe("failed");
    expect(result.detail).toMatch(/connector/i);
    expect(model.sent).toEqual([]);
  });

  it("stops after the run's time limit", async () => {
    const { result } = await run([reads], { maxSeconds: 0.05 });
    expect(result.stop).toBe("time_limit");
  });
});

it("gives the SDK's process the API key and our limits, and no company secret", () => {
  const env = childEnv({ PATH: "p", ANTHROPIC_API_KEY: "k", AP_KARACHI_FOODS_CLIENT_SECRET: "s", OWNER_DEV_URL: "u" }, LIMITS);
  expect(env).toMatchObject({ PATH: "p", ANTHROPIC_API_KEY: "k", CLAUDE_CODE_MAX_RETRIES: "2", API_TIMEOUT_MS: "90000" });
  expect(Object.keys(env).filter((k) => k.startsWith("AP_") || k.startsWith("OWNER_"))).toEqual([]);
});

it("reads the text of a tool result in each shape", () => {
  expect([textOf("a"), textOf([{ type: "text", text: "a" }]), textOf({ content: [{ type: "text", text: "a" }] })]).toEqual(["a", "a", "a"]);
  expect(ALLOWED_TOOLS).toHaveLength(5);
});

describe("partial results", () => {
  const data = (value: unknown) => `[data note]\n${JSON.stringify(value)}`;

  it("lists what was not checked, and refuses a verdict for a document it never looked up", () => {
    const tools = createTools();
    tools.observe("list_open_invoices", {}, data(listing));
    expect(() => tools.run("record_verdict", match)).toThrow();
    tools.observe("get_purchase_order", { po_ref: "KF-PO-1001" }, "ok");
    tools.observe("get_goods_receipt", { po_ref: "KF-PO-1001" }, "ok");
    tools.run("record_verdict", match);
    expect(tools.report()).toMatchObject({ listComplete: true, unchecked: ["KF-WS-17"] });
    expect(() => tools.run("record_verdict", { ...match, invoice_number: "LT-INV-3001" })).toThrow();
    expect(() => tools.run("record_verdict", { ...match, invoice_number: "KF-WS-17" })).toThrow();
    tools.run("record_verdict", { ...match, invoice_number: "KF-WS-17", verdict: "needs_person" });
    expect(tools.report().unchecked).toEqual([]);
  });

  it("sends an invoice with an unused credit against it to a person, and only that one", () => {
    const tools = createTools();
    const two = { invoices: ["1001", "1002"].map((n) => ({ invoice_number: `INV-${n}`, po_ref: `PO-${n}` })), unused_credits: [{ credit_number: "CR-1", against_invoice: "INV-1001" }], next_cursor: null };
    tools.observe("list_open_invoices", {}, JSON.stringify(two));
    for (const n of ["1001", "1002"]) for (const tool of ["get_purchase_order", "get_goods_receipt"]) tools.observe(tool, { po_ref: `PO-${n}` }, "ok");
    expect(() => tools.run("record_verdict", { ...match, invoice_number: "INV-1001" })).toThrow(/needs a person/);
    tools.run("record_verdict", { ...match, invoice_number: "INV-1001", verdict: "needs_person" });
    tools.run("record_verdict", { ...match, invoice_number: "INV-1002" });
    expect(tools.report().checked).toHaveLength(2);
  });

  it("never calls a run complete when the list was not read", () => {
    expect(createTools().report().listComplete).toBe(false);
  });
});

it("prices a call from its usage", () => {
  expect(costUsd({ input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 1000 })).toBeCloseTo(0.00061, 8);
});

describe("one company only", () => {
  const env = { AP_KARACHI_FOODS_CLIENT_ID: "k", AP_KARACHI_FOODS_CLIENT_SECRET: "ks", AP_LAHORE_TRADERS_CLIENT_ID: "l", AP_LAHORE_TRADERS_CLIENT_SECRET: "ls" };

  it("signs in with the chosen company's credential only", async () => {
    let body = "";
    const fetcher = (async (_url: unknown, init?: RequestInit) => {
      body = String(init?.body);
      return Response.json({ access_token: "t" });
    }) as typeof fetch;
    expect((await connectorFor("karachi-foods", env, fetcher)).token).toBe("t");
    expect(new URLSearchParams(body).get("client_id")).toBe("k");
    expect(body).not.toContain("=ls");
  });

  it("stops when the company has no credential, or the connector refuses it", async () => {
    await expect(connectorFor("karachi-foods", {})).rejects.toThrow(/AP_KARACHI_FOODS/);
    const refuse = (async () => Response.json({ error: "invalid_client" }, { status: 401 })) as typeof fetch;
    await expect(connectorFor("karachi-foods", env, refuse)).rejects.toThrow(/401 invalid_client/);
  });
});
