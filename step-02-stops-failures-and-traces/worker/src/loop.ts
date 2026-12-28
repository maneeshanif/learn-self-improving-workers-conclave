import type Anthropic from "@anthropic-ai/sdk";

export type ModelClient = {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message & { _request_id?: string | null }>;
  };
};

export type Tools = { definitions: Anthropic.Tool[]; run(name: string, input: unknown): unknown };

export type Span = { turn: number; tool: string; input: unknown; ms: number; ok: boolean };

export type Turn = { turn: number; stopReason: string | null; input: number; output: number };

export type LoopResult = {
  status: "done" | "incomplete" | "refused" | "turn_limit";
  text: string;
  messages: Anthropic.MessageParam[];
  requestIds: string[];
  spans: Span[];
  turns: Turn[];
  usage: { input: number; output: number };
};

type Options = { client: ModelClient; tools: Tools; model: string; system: string; prompt: string; maxTurns?: number };

export async function runLoop({ client, tools, model, system, prompt, maxTurns = 20 }: Options): Promise<LoopResult> {
  // The API keeps nothing between calls: this array is the whole conversation.
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  const requestIds: string[] = [];
  const spans: Span[] = [];
  const turns: Turn[] = [];
  const usage = { input: 0, output: 0 };
  let text = "";
  const finish = (status: LoopResult["status"]): LoopResult => ({ status, text, messages, requestIds, spans, turns, usage });

  for (let turn = 1; turn <= maxTurns; turn++) {
    const res = await client.messages.create({ model, system, max_tokens: 8000, tools: tools.definitions, messages });
    if (res._request_id) requestIds.push(res._request_id);
    usage.input += res.usage.input_tokens;
    usage.output += res.usage.output_tokens;
    turns.push({ turn, stopReason: res.stop_reason, input: res.usage.input_tokens, output: res.usage.output_tokens });
    messages.push({ role: "assistant", content: res.content });
    text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

    switch (res.stop_reason) {
      case "end_turn":
        return finish("done");
      case "max_tokens":
      case "model_context_window_exceeded":
        return finish("incomplete");
      case "refusal":
        return finish("refused");
      case "tool_use":
        break;
      default:
        throw new Error(`Unexpected stop reason: ${res.stop_reason}`);
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      const started = performance.now();
      let content: string;
      let ok = true;
      try {
        content = JSON.stringify(tools.run(block.name, block.input));
      } catch (error) {
        ok = false;
        content = error instanceof Error ? error.message : String(error);
      }
      spans.push({ turn, tool: block.name, input: block.input, ms: Math.round(performance.now() - started), ok });
      results.push({ type: "tool_result", tool_use_id: block.id, content, ...(ok ? {} : { is_error: true }) });
    }
    messages.push({ role: "user", content: results });
  }
  return finish("turn_limit");
}
