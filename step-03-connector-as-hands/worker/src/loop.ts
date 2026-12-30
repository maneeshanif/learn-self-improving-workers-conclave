import type Anthropic from "@anthropic-ai/sdk";
import { SpanStatusCode } from "@opentelemetry/api";
import { costUsd, RunBudget } from "./budget.ts";
import { CONNECTOR_BETA, type Limits } from "./config.ts";
import { type Connector, READ_TOOLS } from "./connector.ts";
import { describeError, isRetryable } from "./retry.ts";
import type { RunTrace } from "./trace.ts";

type Reply = Anthropic.Beta.BetaMessage & { _request_id?: string | null };

export type ModelClient = {
  beta: {
    messages: {
      create(params: Anthropic.Beta.MessageCreateParamsNonStreaming, options?: { timeout: number }): Promise<Reply>;
    };
  };
};

export type Tools = {
  definitions: Anthropic.Beta.BetaTool[];
  run(name: string, input: unknown): unknown;
  observe(name: string, input: unknown, resultText: string): void;
};

export type StopReason = "finished" | "turn_limit" | "cost_cap" | "time_limit" | "model_declined" | "failed";
export type ToolSpan = { turn: number; tool: string; input: unknown; ms: number; ok: boolean; where: "worker" | "connector" };
export type Turn = { turn: number; stopReason: string | null; input: number; output: number; cacheWrite: number; cacheRead: number; costUsd: number };

export type LoopResult = {
  stop: StopReason;
  detail: string;
  text: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  requestIds: string[];
  spans: ToolSpan[];
  turns: Turn[];
  costUsd: number;
};

type Options = {
  client: ModelClient;
  tools: Tools;
  connector: Connector;
  model: string;
  system: string;
  prompt: string;
  limits: Limits;
  trace?: RunTrace;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// Only ids and verdicts go into a span, never a whole document.
const summary = (input: unknown) => {
  const { po_ref, invoice_number, verdict, cursor } = (input ?? {}) as Record<string, unknown>;
  return JSON.stringify({ po_ref, invoice_number, verdict, cursor });
};

export async function runLoop(options: Options): Promise<LoopResult> {
  const { client, tools, connector, model, system, prompt, limits, trace, now = Date.now, sleep = wait } = options;
  const budget = new RunBudget(limits, now);
  // The API keeps nothing between calls: this array is the whole conversation.
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
  // Calls the Model API has made on the connector whose result has not arrived yet.
  const pending = new Map<string, { name: string; input: unknown }>();
  const requestIds: string[] = [];
  const spans: ToolSpan[] = [];
  const turns: Turn[] = [];
  let text = "";

  const finish = (stop: StopReason, detail = ""): LoopResult => {
    trace?.root.setAttributes({ "lsiw.stop_reason": stop, "lsiw.cost_usd": budget.spentUsd });
    return { stop, detail, text, messages, requestIds, spans, turns, costUsd: budget.spentUsd };
  };

  // The fixed start of every request is marked for caching.
  const cached = { type: "ephemeral" } as const;
  const params = (): Anthropic.Beta.MessageCreateParamsNonStreaming => ({
    model,
    max_tokens: 8000,
    betas: [CONNECTOR_BETA],
    // The token goes in this request: the Model API signs in to the connector with it.
    mcp_servers: [{ type: "url", url: connector.url, name: "stockroom", authorization_token: connector.token }],
    system: [{ type: "text", text: system, cache_control: cached }],
    tools: [
      {
        type: "mcp_toolset",
        mcp_server_name: "stockroom",
        default_config: { enabled: false },
        configs: Object.fromEntries(READ_TOOLS.map((name) => [name, { enabled: true }])),
      },
      ...tools.definitions.map((t, i) => (i === tools.definitions.length - 1 ? { ...t, cache_control: cached } : t)),
    ],
    messages,
  });

  // One model call, with our retries. Returns a reply, or why the run has to stop.
  async function call(): Promise<Reply | LoopResult> {
    for (let attempt = 0; ; attempt++) {
      const timeout = Math.ceil(Math.min(limits.requestTimeoutSeconds, budget.secondsLeft()) * 1000);
      const span = trace?.span(`chat ${model}`);
      span?.setAttributes({ "gen_ai.operation.name": "chat", "gen_ai.request.model": model, "lsiw.attempt": attempt + 1 });
      try {
        const res = await client.beta.messages.create(params(), { timeout });
        const cost = costUsd(res.usage);
        span?.setAttributes({
          "gen_ai.usage.input_tokens": res.usage.input_tokens,
          "gen_ai.usage.output_tokens": res.usage.output_tokens,
          "gen_ai.usage.cache_read.input_tokens": res.usage.cache_read_input_tokens ?? 0,
          "gen_ai.usage.cache_creation.input_tokens": res.usage.cache_creation_input_tokens ?? 0,
          "gen_ai.response.finish_reasons": [String(res.stop_reason)],
          "lsiw.cost_usd": cost,
          "lsiw.request_id": res._request_id ?? "",
        });
        span?.end();
        return res;
      } catch (error) {
        const requestId = (error as { requestID?: string | null }).requestID;
        if (requestId) requestIds.push(requestId);
        span?.setAttributes({ "lsiw.request_id": requestId ?? "" });
        span?.setStatus({ code: SpanStatusCode.ERROR, message: describeError(error) });
        span?.end();
        if (budget.secondsLeft() <= 0) return finish("time_limit", describeError(error));
        const pause = limits.retryWaitsSeconds[attempt];
        if (!isRetryable(error) || pause === undefined) return finish("failed", describeError(error));
        // Never start a wait the run's time budget can't pay for.
        if (pause >= budget.secondsLeft()) return finish("time_limit", describeError(error));
        await sleep(pause * 1000);
      }
    }
  }

  for (;;) {
    const limit = budget.exceeded();
    if (limit) return finish(limit);

    const res = await call();
    if ("stop" in res) return res;
    budget.turns += 1;
    const cost = costUsd(res.usage);
    budget.spentUsd += cost;
    if (res._request_id) requestIds.push(res._request_id);
    turns.push({
      turn: budget.turns,
      stopReason: res.stop_reason,
      input: res.usage.input_tokens,
      output: res.usage.output_tokens,
      cacheWrite: res.usage.cache_creation_input_tokens ?? 0,
      cacheRead: res.usage.cache_read_input_tokens ?? 0,
      costUsd: cost,
    });
    messages.push({ role: "assistant", content: res.content });
    text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

    // One pass in reply order, so a connector read counts before a verdict that follows it.
    const goesOn = res.stop_reason === "tool_use" || res.stop_reason === "pause_turn";
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const block of res.content) {
      if (block.type === "mcp_tool_use") pending.set(block.id, { name: block.name, input: block.input });
      if (block.type === "mcp_tool_result") {
        const call = pending.get(block.tool_use_id) ?? { name: "unknown", input: undefined };
        const ok = !block.is_error;
        const answer = typeof block.content === "string" ? block.content : (block.content ?? []).map((c) => ("text" in c ? c.text : "")).join("");
        // It ran between the Model API and the connector: the reply says that it happened, not how long it took.
        toolSpan(call.name, block.tool_use_id, call.input, "connector", ok)?.end();
        spans.push({ turn: budget.turns, tool: call.name, input: call.input, ms: 0, ok, where: "connector" });
        if (ok) tools.observe(call.name, call.input, answer);
      }
      if (block.type !== "tool_use" || !goesOn) continue;
      const started = performance.now();
      let content: string;
      let ok = true;
      try {
        content = JSON.stringify(tools.run(block.name, block.input));
      } catch (error) {
        ok = false;
        content = error instanceof Error ? error.message : String(error);
      }
      toolSpan(block.name, block.id, block.input, "worker", ok)?.end();
      spans.push({ turn: budget.turns, tool: block.name, input: block.input, ms: Math.round(performance.now() - started), ok, where: "worker" });
      results.push({ type: "tool_result", tool_use_id: block.id, content, ...(ok ? {} : { is_error: true }) });
    }

    switch (res.stop_reason) {
      case "end_turn":
        return finish("finished");
      case "refusal":
        return finish("model_declined", text);
      case "tool_use":
      case "pause_turn":
        break;
      default:
        return finish("failed", `The reply stopped with ${res.stop_reason}`);
    }
    if (results.length) messages.push({ role: "user", content: results });
  }

  function toolSpan(name: string, id: string, input: unknown, where: string, ok: boolean) {
    const span = trace?.span(`execute_tool ${name}`);
    span?.setAttributes({ "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": name, "gen_ai.tool.call.id": id, "lsiw.input": summary(input), "lsiw.where": where });
    if (!ok) span?.setStatus({ code: SpanStatusCode.ERROR });
    return span;
  }
}
