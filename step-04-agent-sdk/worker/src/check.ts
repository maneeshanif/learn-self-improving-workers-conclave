// After a person has reviewed a held run: check the saved results again. No model call.
import { heldPath, listHeld, recheck } from "./approvals.ts";

const held = listHeld("state");
if (!held.length) console.log("No run is held.");
for (const run of held) {
  const failures = recheck("state", run);
  console.log(`Run ${run.sessionId}, ${run.company}: ${run.snapshot.verdicts.length} verdicts saved.`);
  if (!failures.length) {
    console.log(run.proposals.length ? "  It passes now. Answer the proposals with: npm run approve" : "  It passes now. It proposed nothing.");
    continue;
  }
  for (const f of failures) console.log(`  ${f.invoice ?? "the whole run"}: ${f.why}`);
  console.log(`  Still held. The results are in ${heldPath("state", run.sessionId)}. If the run itself stopped early, start a new triage.`);
  process.exitCode = 1;
}
