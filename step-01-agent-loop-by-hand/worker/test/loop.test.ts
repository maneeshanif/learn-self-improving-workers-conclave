import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { type ModelClient, runLoop } from "../src/loop.ts";
import { createTools } from "../src/tools.ts";

type Reply = { stop_reason: Anthropic.StopReason; content: unknown[] };

function fakeClient(replies: Reply[]) {
  const sent: Anthropic.MessageParam[][] = [];
  const client: ModelClient = {
    messages: {
      async create(params) {
        sent.push(structuredClone(params.messages));
        const reply = replies.shift();
        if (!reply) throw new Error("The loop called the model more often than expected");
        return { ...reply, usage: { input_tokens: 1, output_tokens: 1 } } as unknown as Anthropic.Message;
      },
    },
  };
  return { client, sent };
}

const use = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input });
const end: Reply = { stop_reason: "end_turn", content: [{ type: "text", text: "done" }] };
const run = (client: ModelClient, maxTurns?: number) =>
  runLoop({ client, tools: createTools("karachi-foods"), model: "fake", system: "s", prompt: "p", maxTurns });
const resultsOf = (message: Anthropic.MessageParam | undefined) => message?.content as Anthropic.ToolResultBlockParam[];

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
    const result = await run(client);
    expect(result.status).toBe("done");
    expect(resultsOf(sent[1]?.[2]).map((r) => r.is_error)).toEqual([true, true]);
  });

  it("stops on end_turn after one call", async () => {
    const { client, sent } = fakeClient([end]);
    expect(await run(client)).toMatchObject({ status: "done", text: "done" });
    expect(sent).toHaveLength(1);
  });

  it("does not report a cut-off or refused run as done", async () => {
    for (const [stop_reason, status] of [["max_tokens", "incomplete"], ["refusal", "refused"]] as const) {
      const { client } = fakeClient([{ stop_reason, content: [] }]);
      expect((await run(client)).status).toBe(status);
    }
  });

  it("stops at the turn limit", async () => {
    const again = (): Reply => ({ stop_reason: "tool_use", content: [use("a", "list_open_invoices", {})] });
    const { client } = fakeClient([again(), again()]);
    expect((await run(client, 2)).status).toBe("turn_limit");
  });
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
    expect(paths.every((p) => p.includes("karachi-foods") && !p.includes("lahore-traders"))).toBe(true);
  });

  it("refuses a company passed by the model", () => {
    const tools = createTools("karachi-foods");
    expect(() => tools.run("list_open_invoices", { company: "lahore-traders" })).toThrow();
  });
});
