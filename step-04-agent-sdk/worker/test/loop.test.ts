import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { costUsd } from "../src/budget.ts";
import { LIMITS, type Limits } from "../src/config.ts";
import { connectorFor, READ_TOOLS } from "../src/connector.ts";
import { type ModelClient, runLoop } from "../src/loop.ts";
import { createTools } from "../src/tools.ts";

type Reply = { stop_reason: Anthropic.StopReason; content: unknown[]; outputTokens?: number };

// A step is a reply, or an error the fake API throws.
function fakeClient(steps: (Reply | Error)[]) {
  const sent: Anthropic.Beta.BetaMessageParam[][] = [];
  const timeouts: number[] = [];
  const requests: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const client: ModelClient = {
    beta: {
      messages: {
        async create(params, options) {
          requests.push(structuredClone(params));
          sent.push(structuredClone(params.messages));
          timeouts.push(options?.timeout ?? 0);
          const step = steps.shift();
          if (!step) throw new Error("The loop called the model more often than expected");
          if (step instanceof Error) throw step;
          return { ...step, usage: { input_tokens: 1, output_tokens: step.outputTokens ?? 1 } } as unknown as Anthropic.Beta.BetaMessage;
        },
      },
    },
  };
  return { client, sent, timeouts, requests };
}

const use = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input });
const end: Reply = { stop_reason: "end_turn", content: [{ type: "text", text: "done" }] };
const again = (): Reply => ({ stop_reason: "tool_use", content: [use("a", "record_verdict", {})] });
const answer = (data: unknown) => `[data note]\n${JSON.stringify(data)}`;
const listing = answer({ invoices: [{ invoice_number: "KF-INV-3001", po_ref: "KF-PO-1001" }], unused_credits: [{ credit_number: "KF-WS-17", against_invoice: null }], next_cursor: null });
const remote = (id: string, name: string, input: object, text: string, is_error = false) => [
  { type: "mcp_tool_use", id, name, server_name: "stockroom", input },
  { type: "mcp_tool_result", tool_use_id: id, is_error, content: [{ type: "text", text }] },
];
const reads = [
  ...remote("m1", "list_open_invoices", {}, listing),
  ...remote("m2", "get_purchase_order", { po_ref: "KF-PO-1001" }, "ok"),
  ...remote("m3", "get_goods_receipt", { po_ref: "KF-PO-1001" }, "ok"),
];
const match = { invoice_number: "KF-INV-3001", verdict: "match", reason: "r" };
const apiError = (status: number) => Anthropic.APIError.generate(status, undefined, `status ${status}`, new Headers());
const resultsOf = (message: Anthropic.Beta.BetaMessageParam | undefined) => message?.content as Anthropic.Beta.BetaToolResultBlockParam[];

function run(client: ModelClient, limits: Partial<Limits> = {}, extra: { now?: () => number; pauses?: number[]; tools?: ReturnType<typeof createTools> } = {}) {
  return runLoop({
    client,
    tools: extra.tools ?? createTools(),
    connector: { url: "https://connector.test/mcp", token: "test-token" },
    model: "fake",
    system: "s",
    prompt: "p",
    limits: { ...LIMITS, ...limits },
    now: extra.now,
    sleep: async (ms) => void extra.pauses?.push(ms),
  });
}

describe("agent loop", () => {
  it("sends one tool_result per local tool_use, matched by id, in one message", async () => {
    const content = [...reads, use("a", "record_verdict", match), use("b", "no_such_tool", {})];
    const { client, sent } = fakeClient([{ stop_reason: "tool_use", content }, end]);
    expect((await run(client)).stop).toBe("finished");
    expect(sent[1]?.[1]?.content).toEqual(content);
    expect(resultsOf(sent[1]?.[2]).map((r) => [r.tool_use_id, r.is_error ?? false])).toEqual([["a", false], ["b", true]]);
  });

  it("asks the connector for the four read tools and no other", async () => {
    const { client, requests } = fakeClient([end]);
    await run(client);
    const toolset = requests[0]?.tools?.[0] as Anthropic.Beta.BetaMCPToolset;
    expect(toolset.default_config).toEqual({ enabled: false });
    expect(Object.keys(toolset.configs ?? {})).toEqual([...READ_TOOLS]);
    expect(requests[0]?.betas).toEqual(["mcp-client-2025-11-20"]);
  });

  it("records a span for each server-side call, and never the token", async () => {
    const { client } = fakeClient([{ stop_reason: "end_turn", content: [...reads, ...remote("m4", "get_invoice", { invoice_number: "X" }, "No invoice", true)] }]);
    const result = await run(client);
    expect(result.spans.map((s) => [s.tool, s.where, s.ok])).toEqual([
      ["list_open_invoices", "connector", true],
      ["get_purchase_order", "connector", true],
      ["get_goods_receipt", "connector", true],
      ["get_invoice", "connector", false],
    ]);
    expect(JSON.stringify(result)).not.toContain("test-token");
  });

  it("goes on after pause_turn without adding a message", async () => {
    const { client, sent } = fakeClient([{ stop_reason: "pause_turn", content: reads }, end]);
    expect((await run(client)).stop).toBe("finished");
    expect(sent[1]?.map((m) => m.role)).toEqual(["user", "assistant"]);
  });
});

describe("the six stop reasons", () => {
  it("finished", async () => {
    expect((await run(fakeClient([end]).client)).stop).toBe("finished");
  });

  it("turn_limit, checked before the next call", async () => {
    const { client, sent } = fakeClient([again(), again()]);
    expect((await run(client, { maxTurns: 2 })).stop).toBe("turn_limit");
    expect(sent).toHaveLength(2);
  });

  it("cost_cap, checked before the next call", async () => {
    const { client, sent } = fakeClient([{ ...again(), outputTokens: 30_000 }]);
    expect((await run(client)).stop).toBe("cost_cap");
    expect(sent).toHaveLength(1);
  });

  it("time_limit", async () => {
    let clock = 0;
    const { client, sent } = fakeClient([again()]);
    const result = await run(client, {}, { now: () => (clock += 100_000) });
    expect(result.stop).toBe("time_limit");
    expect(sent.length).toBeLessThanOrEqual(1);
  });

  it("model_declined, showing what it said", async () => {
    const { client } = fakeClient([{ stop_reason: "refusal", content: [{ type: "text", text: "I can't" }] }]);
    expect(await run(client)).toMatchObject({ stop: "model_declined", detail: "I can't" });
  });

  it("failed, at once, for our own errors", async () => {
    for (const status of [400, 401]) {
      const { client, sent } = fakeClient([apiError(status)]);
      expect((await run(client)).stop).toBe("failed");
      expect(sent).toHaveLength(1);
    }
  });

  it("failed for a cut-off reply", async () => {
    expect((await run(fakeClient([{ stop_reason: "max_tokens", content: [] }]).client)).stop).toBe("failed");
  });
});

describe("retries", () => {
  it("succeeds on the third attempt, waiting 2 then 5 seconds", async () => {
    const pauses: number[] = [];
    const { client, sent } = fakeClient([apiError(529), new Anthropic.APIConnectionTimeoutError(), end]);
    expect((await run(client, {}, { pauses })).stop).toBe("finished");
    expect(sent).toHaveLength(3);
    expect(pauses).toEqual([2000, 5000]);
  });

  it("gives up after two retries", async () => {
    const { client, sent } = fakeClient([apiError(429), apiError(500), apiError(529)]);
    expect((await run(client)).stop).toBe("failed");
    expect(sent).toHaveLength(3);
  });

  it("stays inside the run's time budget", async () => {
    const { client, sent, timeouts } = fakeClient([apiError(529)]);
    expect((await run(client, { maxSeconds: 1.5 })).stop).toBe("time_limit");
    expect(sent).toHaveLength(1);
    expect(timeouts[0]).toBeLessThanOrEqual(1500);
  });
});

describe("partial results", () => {
  it("lists what was not checked, and refuses a verdict for a document it never looked up", async () => {
    const tools = createTools();
    tools.observe("list_open_invoices", {}, listing);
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
    const data = { invoices: ["1001", "1002"].map((n) => ({ invoice_number: `INV-${n}`, po_ref: `PO-${n}` })), unused_credits: [{ credit_number: "CR-1", against_invoice: "INV-1001" }], next_cursor: null };
    tools.observe("list_open_invoices", {}, answer(data));
    for (const n of ["1001", "1002"]) for (const tool of ["get_purchase_order", "get_goods_receipt"]) tools.observe(tool, { po_ref: `PO-${n}` }, "ok");
    expect(() => tools.run("record_verdict", { ...match, invoice_number: "INV-1001" })).toThrow(/needs a person/);
    tools.run("record_verdict", { ...match, invoice_number: "INV-1001", verdict: "needs_person" });
    tools.run("record_verdict", { ...match, invoice_number: "INV-1002" });
    expect(tools.report().checked).toHaveLength(2);
  });

  it("never calls a run complete when the list was not read", () => {
    expect(createTools().report().listComplete).toBe(false);
  });

  it("does not count a failed read as a look-up", async () => {
    const tools = createTools();
    const failed = [...remote("m1", "list_open_invoices", {}, listing), ...remote("m2", "get_purchase_order", { po_ref: "KF-PO-1001" }, "down", true), ...remote("m3", "get_goods_receipt", { po_ref: "KF-PO-1001" }, "ok")];
    const { client, sent } = fakeClient([{ stop_reason: "tool_use", content: [...failed, use("a", "record_verdict", match)] }, end]);
    await run(client, {}, { tools });
    expect(resultsOf(sent[1]?.[2])[0]?.is_error).toBe(true);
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
