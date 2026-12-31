import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { context, type Span, trace } from "@opentelemetry/api";
import { JsonTraceSerializer } from "@opentelemetry/otlp-transformer";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";

// One trace per run: a root span, with a child for each model call and tool call.
export function createTrace(company: string) {
  const exporter = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({
    resource: resourceFromAttributes({ "service.name": "lsiw-step-04-worker" }),
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  });
  const tracer = provider.getTracer("triage");
  const root = tracer.startSpan("triage run", { attributes: { "lsiw.company": company } });
  const parent = trace.setSpan(context.active(), root);

  return {
    root,
    span: (name: string, startTime?: number): Span => tracer.startSpan(name, { startTime }, parent),
    // OTLP JSON, so any OpenTelemetry viewer can read it.
    save(dir: string): string {
      root.end();
      const bytes = JsonTraceSerializer.serializeRequest(exporter.getFinishedSpans());
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `${company}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
      writeFileSync(path, bytes ?? new Uint8Array());
      return path;
    },
  };
}
export type RunTrace = ReturnType<typeof createTrace>;
