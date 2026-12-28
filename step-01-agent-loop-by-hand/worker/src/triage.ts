import { parseArgs } from "node:util";
import { MODEL } from "./config.ts";

const { values } = parseArgs({ options: { company: { type: "string" } } });

if (!values.company) {
  console.error("Usage: npm run triage -- --company <karachi-foods|lahore-traders>");
  process.exit(1);
}

// The loop arrives after the design call on what counts as a match.
console.log(`Triage for ${values.company} (model ${MODEL}): not built yet.`);
