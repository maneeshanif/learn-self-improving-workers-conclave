// The learner's design call (NOTES.md, "What counts as done"): no triage goes for approval until this passes.
import type { Pending, Snapshot } from "./approvals.ts";
import type { Verdict } from "./tools.ts";

export type Failure = { invoice: string | null; why: string };

/** `expected` is every document the worker read on the list; `verdicts` is what the triage says about them. */
export function accept(listComplete: boolean, expected: string[], verdicts: Verdict[], hasRecords: (invoice: string) => boolean): Failure[] {
  const failures: Failure[] = [];
  if (!listComplete) failures.push({ invoice: null, why: "the list of open invoices was not read to the end" });
  for (const invoice of expected) {
    const mine = verdicts.filter((v) => v.invoice_number === invoice);
    if (!mine.length) failures.push({ invoice, why: "it was skipped: it has no verdict" });
    if (mine.length > 1) failures.push({ invoice, why: "it is listed more than once" });
    for (const v of mine) {
      if (!v.reason.trim()) failures.push({ invoice, why: "its verdict gives no reason" });
      // Needs a person may be about a record that is missing, so the reason is its evidence.
      if (v.verdict !== "needs_person" && !hasRecords(invoice)) {
        failures.push({ invoice, why: `it says ${v.verdict}, but its lines, purchase order and goods receipt were not all read` });
      }
    }
  }
  for (const v of verdicts) if (!expected.includes(v.invoice_number)) failures.push({ invoice: v.invoice_number, why: "it is not on the list of open documents" });
  return failures;
}

export function acceptSnapshot(s: Snapshot): Failure[] {
  const po = new Map(s.open);
  const [invoices, orders, receipts] = [new Set(s.invoices.map(([k]) => k)), new Set(s.orders.map(([k]) => k)), new Set(s.receipts.map(([k]) => k))];
  return accept(s.listComplete, s.open.map(([k]) => k), s.verdicts, (invoice) => {
    const order = po.get(invoice);
    return invoices.has(invoice) && Boolean(order) && orders.has(order!) && receipts.has(order!);
  });
}

export type Held = Pending & { failures: Failure[] };
