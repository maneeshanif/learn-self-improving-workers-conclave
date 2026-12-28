import { type Limits, PRICES } from "./config.ts";

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export function costUsd(usage: Usage): number {
  const write = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const price = usage.input_tokens + write + read > PRICES.longPromptTokens ? PRICES.long : PRICES.short;
  return (usage.input_tokens * price.input + write * price.cacheWrite + read * price.cacheRead + usage.output_tokens * price.output) / 1e6;
}

// The model never stops for cost or time, so our code checks before every call.
// Cost is only known after a reply, so one call can end above the cap.
export class RunBudget {
  turns = 0;
  spentUsd = 0;
  readonly limits: Limits;
  private readonly now: () => number;
  private readonly started: number;

  constructor(limits: Limits, now: () => number = Date.now) {
    this.limits = limits;
    this.now = now;
    this.started = now();
  }

  secondsLeft(): number {
    return this.limits.maxSeconds - (this.now() - this.started) / 1000;
  }

  exceeded(): "turn_limit" | "cost_cap" | "time_limit" | null {
    if (this.turns >= this.limits.maxTurns) return "turn_limit";
    if (this.spentUsd >= this.limits.maxCostUsd) return "cost_cap";
    if (this.secondsLeft() <= 0) return "time_limit";
    return null;
  }
}
