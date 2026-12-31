// A pretend Model API and a pretend connector on this computer, so the real SDK can be tested without spending.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
export type Sent = { system?: unknown; tools?: { name: string }[]; messages: { role: string; content: unknown }[] };

const read = async (req: IncomingMessage) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
};
const listen = async (server: Server) => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};
const close = (server: Server) => () => {
  server.closeAllConnections();
  server.close();
};

function stream(res: ServerResponse, n: number, content: Block[]) {
  res.writeHead(200, { "content-type": "text/event-stream", "request-id": `req_fake_${n}` });
  const send = (data: { type: string }) => res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
  const usage = { input_tokens: 100, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  send({ type: "message_start", message: { id: `msg_${n}`, type: "message", role: "assistant", model: "claude-haiku-5-5", content: [], stop_reason: null, stop_sequence: null, usage } } as never);
  content.forEach((block, index) => {
    const start = block.type === "text" ? { type: "text", text: "" } : { type: "tool_use", id: block.id, name: block.name, input: {} };
    send({ type: "content_block_start", index, content_block: start } as never);
    const delta = block.type === "text" ? { type: "text_delta", text: block.text } : { type: "input_json_delta", partial_json: JSON.stringify(block.input) };
    send({ type: "content_block_delta", index, delta } as never);
    send({ type: "content_block_stop", index } as never);
  });
  const stop_reason = content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn";
  send({ type: "message_delta", delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 20 } } as never);
  send({ type: "message_stop" });
  res.end();
}

export async function fakeModel(replies: Block[][]) {
  const sent: Sent[] = [];
  const server = createServer(async (req, res) => {
    const body = await read(req);
    if (req.method !== "POST" || !req.url?.startsWith("/v1/messages") || req.url.includes("count_tokens")) {
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
      return;
    }
    sent.push(JSON.parse(body) as Sent);
    stream(res, sent.length, replies[sent.length - 1] ?? [{ type: "text", text: "done" }]);
  });
  return { url: await listen(server), sent, close: close(server) };
}

export async function fakeConnector(tools: string[], answer: (tool: string) => object, token = "test-token") {
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    const body = await read(req);
    if (req.headers.authorization !== `Bearer ${token}`) return void res.writeHead(401).end();
    if (req.method !== "POST") return void res.writeHead(405).end();
    const { id, method, params } = JSON.parse(body);
    if (id === undefined) return void res.writeHead(202).end();
    const data = method === "tools/call" ? answer(params.name) : undefined;
    if (method === "tools/call") calls.push(params.name);
    const result =
      method === "initialize" ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } }
      : method === "tools/list" ? { tools: tools.map((name) => ({ name, description: name, inputSchema: { type: "object", properties: { po_ref: { type: "string" } } }, annotations: { readOnlyHint: true } })) }
      : method === "tools/call" ? { content: [{ type: "text", text: `[Data from the company database.]\n${JSON.stringify(data)}` }], structuredContent: data }
      : {};
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
  });
  return { url: `${await listen(server)}/mcp`, calls, close: close(server) };
}
