// The scripted demo model (sites/_shared/scripted-model.js) served over HTTP, as an
// OpenAI-compatible provider on 127.0.0.1. The browser test uses the in-page demo model
// instead; this server is for trying the local sites with a provider URL of its own.
import http from "node:http";
import { ScriptedModel } from "../../sites/_shared/scripted-model.js";

/**
 * Start the fake provider.
 *
 * :param port: The port on 127.0.0.1.
 * :return: {server, model}.
 */
export function startFakeLlm(port) {
  const model = new ScriptedModel();
  const server = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    if (request.method === "GET" && request.url.endsWith("/models")) {
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ id: "fake-model" }] }));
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
