// The scripted test model (scripted-model.mjs) served over HTTP, as an
// OpenAI-compatible provider on 127.0.0.1, for the local browser test.
// (The live run answers the same requests by routing them in the browser.)
import http from "node:http";
import { ScriptedModel } from "./scripted-model.mjs";

/**
 * Start the fake provider.
 *
 * :param port: The port on 127.0.0.1.
 * :return: {server, model}.
 */
export function startFakeLlm(port) {
  const model = new ScriptedModel();
  // The fourth model request is turned away once with HTTP 429, as a free key's
  // per-minute limit would, so the run also checks that the page waits and retries.
  let posts = 0;
  model.limited = 0;
  const server = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    if (request.method === "GET" && request.url.endsWith("/models")) {
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ id: ScriptedModel.MODEL }] }));
      return;
    }
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        response.writeHead(400).end();
        return;
      }
      posts += 1;
      if (posts === 4) {
        model.limited += 1;
        response.writeHead(429, { "Content-Type": "application/json", "retry-after": "1" }).end(JSON.stringify({ error: { message: "Rate limit reached on tokens per minute (TPM): Limit 8000. Please try again in 1s." } }));
        return;
      }
      model.requests.push(raw);
      response.writeHead(200, { "Content-Type": "text/event-stream" }).end(ScriptedModel.stream(model.reply(body)));
    });
  });
  server.listen(port, "127.0.0.1");
  return { server, model };
}

if (process.argv[1] && process.argv[1].endsWith("fake-llm.mjs")) {
  startFakeLlm(Number(process.argv[2] || 9099));
  console.log("Fake LLM on http://127.0.0.1:" + (process.argv[2] || 9099) + "/v1");
}
