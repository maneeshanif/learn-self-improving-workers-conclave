// The learner's rule for "done": everything read, each document once, each verdict backed.
import { describe, expect, it } from "vitest";
import { accept } from "../src/accept.ts";
import type { Verdict } from "../src/tools.ts";

const verdict = (invoice_number: string, extra: Partial<Verdict> = {}): Verdict => ({ invoice_number, verdict: "match", reason: "r", ...extra });
const read = () => true;
const whys = (...args: Parameters<typeof accept>) => accept(...args).map((f) => `${f.invoice}: ${f.why}`);

describe("the acceptance check", () => {
  it("passes a triage with every document once, backed, from a list read to the end", () => {
    expect(whys(true, ["A", "B"], [verdict("A"), verdict("B")], read)).toEqual([]);
  });
  it("refuses a skipped document and one listed twice, even though the counts agree", () => {
    expect(whys(true, ["A", "B"], [verdict("A"), verdict("A")], read)).toEqual(["A: it is listed more than once", "B: it was skipped: it has no verdict"]);
  });
  it("refuses a list that was not read to the end", () => {
    expect(whys(false, ["A"], [verdict("A")], read)).toEqual(["null: the list of open invoices was not read to the end"]);
  });
  it("refuses a match or mismatch whose records were not read, and a verdict with no reason", () => {
    expect(whys(true, ["A"], [verdict("A", { verdict: "mismatch" })], () => false)).toHaveLength(1);
    expect(whys(true, ["A"], [verdict("A", { reason: " " })], read)).toEqual(["A: its verdict gives no reason"]);
    expect(whys(true, ["A"], [verdict("A", { verdict: "needs_person" })], () => false)).toEqual([]);
  });
});
