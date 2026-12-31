import { PRICES } from "./config.ts";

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
