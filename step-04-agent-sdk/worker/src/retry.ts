import Anthropic from "@anthropic-ai/sdk";

// Retry the service's problems. Anything else is ours to fix, so stop at once.
export function isRetryable(error: unknown): boolean {
  if (error instanceof Anthropic.APIConnectionError) return true; // includes timeouts
  if (error instanceof Anthropic.APIError) return [429, 500, 504, 529].includes(error.status ?? 0);
  return false;
}

export function describeError(error: unknown): string {
  if (error instanceof Anthropic.APIError) return `${error.status ?? "no reply"}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}
