// The model is pinned here and nowhere else, so a change is one reviewed line.
export const MODEL = "claude-haiku-5-5";

// The deployed MCP server (../connector). Model API calls it, not this process.
export const CONNECTOR_URL = "https://lsiw-step-03-connector.manees7865.workers.dev";
export const CONNECTOR_BETA = "mcp-client-2025-11-20";

// US dollars per million tokens. Checked on 29 December 2026:
// https://platform.claude.com/docs/en/about-claude/pricing
export const PRICES = {
  checked: "2026-12-29",
  longPromptTokens: 100_000,
  short: { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
  long: { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 },
};

// The learner's design call (NOTES.md, final row). Change it there first.
export const LIMITS = {
  maxTurns: 5,
  maxCostUsd: 0.01,
  maxSeconds: 180,
  requestTimeoutSeconds: 60,
  retryWaitsSeconds: [2, 5],
};
export type Limits = typeof LIMITS;
