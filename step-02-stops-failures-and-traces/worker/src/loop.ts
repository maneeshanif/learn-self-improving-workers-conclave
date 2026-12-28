import type Anthropic from "@anthropic-ai/sdk";
import { SpanStatusCode } from "@opentelemetry/api";
import { costUsd, RunBudget } from "./budget.ts";
import type { Limits } from "./config.ts";
import { describeError, isRetryable } from "./retry.ts";
import type { RunTrace } from "./trace.ts";

type Reply = Anthropic.Message & { _request_id?: string | null };

export type ModelClient = {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming, options?: { timeout: number }): Promise<Reply>;
  };
};

export type Tools = { definitions: Anthropic.Tool[]; run(name: string, input: unknown): unknown };

export type StopReason = "finished" | "turn_limit" | "cost_cap" | "time_limit" | "model_declined" | "failed";
export type ToolSpan = { turn: number; tool: string; input: unknown; ms: number; ok: boolean };
export type Turn = { turn: number; stopReason: string | null; input: number; output: number; cacheWrite: number; cacheRead: number; costUsd: number };

export type LoopResult = {
  stop: StopReason;
  detail: string;
  text: string;
  messages: Anthropic.MessageParam[];
  requestIds: string[];
  spans: ToolSpan[];
  turns: Turn[];
  costUsd: number;
};

type Options = {
  client: ModelClient;
  tools: Tools;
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
  const { po_number, invoice_number, verdict } = (input ?? {}) as Record<string, unknown>;
  return JSON.stringify({ po_number, invoice_number, verdict });
};

export async function runLoop(options: Options): Promise<LoopResult> {
  const { client, tools, model, system, prompt, limits, trace, now = Date.now, sleep = wait } = options;
  const budget = new RunBudget(limits, now);
  // The API keeps nothing between calls: this array is the whole conversation.
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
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
  const params = () => ({
    model,
    max_tokens: 8000,
    system: [{ type: "text" as const, text: system, cache_control: cached }],
    tools: tools.definitions.map((t, i) => (i === tools.definitions.length - 1 ? { ...t, cache_control: cached } : t)),
    messages,
  });

  // One model call, with our retries. Returns a reply, or why the run has to stop.
  async function call(): Promise<Reply | LoopResult> {
    for (let attempt = 0; ; attempt++) {
      const timeout = Math.ceil(Math.min(limits.requestTimeoutSeconds, budget.secondsLeft()) * 1000);
      const span = trace?.span(`chat ${model}`);
      span?.setAttributes({ "gen_ai.operation.name": "chat", "gen_ai.request.model": model, "lsiw.attempt": attempt + 1 });
      try {
        const res = await client.messages.create(params(), { timeout });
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

    switch (res.stop_reason) {
      case "end_turn":
        return finish("finished");
      case "refusal":
        return finish("model_declined", text);
      case "tool_use":
        break;
      default:
        return finish("failed", `The reply stopped with ${res.stop_reason}`);
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      const span = trace?.span(`execute_tool ${block.name}`);
      span?.setAttributes({ "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": block.name, "gen_ai.tool.call.id": block.id, "lsiw.input": summary(block.input) });
      const started = performance.now();
      let content: string;
      let ok = true;
      try {
        content = JSON.stringify(tools.run(block.name, block.input));
      } catch (error) {
        ok = false;
        content = error instanceof Error ? error.message : String(error);
        span?.setStatus({ code: SpanStatusCode.ERROR });
      }
      span?.end();
      spans.push({ turn: budget.turns, tool: block.name, input: block.input, ms: Math.round(performance.now() - started), ok });
      results.push({ type: "tool_result", tool_use_id: block.id, content, ...(ok ? {} : { is_error: true }) });
    }
    messages.push({ role: "user", content: results });
  }
}
