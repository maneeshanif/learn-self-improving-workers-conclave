import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { costUsd } from "../src/budget.ts";
import { LIMITS, type Limits } from "../src/config.ts";
import { type ModelClient, runLoop } from "../src/loop.ts";
import { createTools } from "../src/tools.ts";

type Reply = { stop_reason: Anthropic.StopReason; content: unknown[]; outputTokens?: number };

// A step is a reply, or an error the fake API throws.
function fakeClient(steps: (Reply | Error)[]) {
  const sent: Anthropic.MessageParam[][] = [];
  const timeouts: number[] = [];
  const client: ModelClient = {
    messages: {
      async create(params, options) {
        sent.push(structuredClone(params.messages));
        timeouts.push(options?.timeout ?? 0);
        const step = steps.shift();
        if (!step) throw new Error("The loop called the model more often than expected");
        if (step instanceof Error) throw step;
        return { ...step, usage: { input_tokens: 1, output_tokens: step.outputTokens ?? 1 } } as unknown as Anthropic.Message;
      },
    },
  };
  return { client, sent, timeouts };
}

const use = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input });
const end: Reply = { stop_reason: "end_turn", content: [{ type: "text", text: "done" }] };
const again = (): Reply => ({ stop_reason: "tool_use", content: [use("a", "list_open_invoices", {})] });
const apiError = (status: number) => Anthropic.APIError.generate(status, undefined, `status ${status}`, new Headers());
const resultsOf = (message: Anthropic.MessageParam | undefined) => message?.content as Anthropic.ToolResultBlockParam[];

function run(client: ModelClient, limits: Partial<Limits> = {}, extra: { now?: () => number; pauses?: number[] } = {}) {
  return runLoop({
    client,
    tools: createTools("karachi-foods"),
    model: "fake",
    system: "s",
    prompt: "p",
    limits: { ...LIMITS, ...limits },
    now: extra.now,
    sleep: async (ms) => void extra.pauses?.push(ms),
  });
}

describe("agent loop", () => {
  it("sends one tool_result per tool_use, matched by id, in one message", async () => {
    const content = [
      use("a", "list_open_invoices", {}),
      use("b", "get_purchase_order", { po_number: "KF-PO-1001" }),
      use("c", "get_goods_receipt", { po_number: "KF-PO-1001" }),
    ];
    const { client, sent } = fakeClient([{ stop_reason: "tool_use", content }, end]);
    await run(client);
    expect(sent[1]?.[1]?.content).toEqual(content);
    expect(resultsOf(sent[1]?.[2]).map((r) => r.tool_use_id)).toEqual(["a", "b", "c"]);
  });

  it("returns a failing tool as is_error instead of crashing", async () => {
    const content = [use("a", "get_purchase_order", { po_number: "LT-PO-1001" }), use("b", "no_such_tool", {})];
    const { client, sent } = fakeClient([{ stop_reason: "tool_use", content }, end]);
    expect((await run(client)).stop).toBe("finished");
    expect(resultsOf(sent[1]?.[2]).map((r) => r.is_error)).toEqual([true, true]);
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
  it("lists what was not checked, and refuses a verdict for a document it never looked up", () => {
    const tools = createTools("karachi-foods");
    const verdict = { invoice_number: "KF-INV-3001", verdict: "match", reason: "r" };
    expect(() => tools.run("record_verdict", verdict)).toThrow();
    tools.run("get_purchase_order", { po_number: "KF-PO-1001" });
    tools.run("get_goods_receipt", { po_number: "KF-PO-1001" });
    tools.run("record_verdict", verdict);
    expect(tools.report().checked).toHaveLength(1);
    expect(tools.report().unchecked).toHaveLength(14);
  });
});

it("prices a call from its usage", () => {
  expect(costUsd({ input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 1000 })).toBeCloseTo(0.00061, 8);
});

describe("one company only", () => {
  it("never reads the other company's files", () => {
    const paths: string[] = [];
    const tools = createTools("karachi-foods", (path) => {
      paths.push(path);
      return readFileSync(path, "utf8");
    });
    tools.run("list_open_invoices", {});
    tools.run("get_purchase_order", { po_number: "KF-PO-1001" });
    tools.run("get_goods_receipt", { po_number: "KF-PO-1001" });
    expect(() => tools.run("get_purchase_order", { po_number: "LT-PO-1001" })).toThrow();
    expect(() => tools.run("record_verdict", { invoice_number: "LT-INV-3001", verdict: "needs_person", reason: "r" })).toThrow();
    expect(paths.every((p) => p.includes("karachi-foods") && !p.includes("lahore-traders"))).toBe(true);
  });

  it("refuses a company passed by the model", () => {
    expect(() => createTools("karachi-foods").run("list_open_invoices", { company: "lahore-traders" })).toThrow();
  });
});
