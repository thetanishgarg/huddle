// A scripted stand-in for an LLM provider, for the browser test only.
//
// It speaks the OpenAI chat completions API (streamed) that the runtime calls, and plays
// each agent the way the agents' instructions ask: Huddle's planner and the three seller
// desks. It decides from the conversation it is sent, so the test drives the real
// pages, partner calls, bridges, consent cards, dialogs and booking windows exactly as a
// real model would, but every run is the same. It also records every request, so the
// test can check that no budget ever reached a model.
import http from "node:http";

const CODE = /HUD1-[A-Z]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[QACX]\d{1,7}-[0-9A-Z]{4}/gi;

/**
 * Plays the agents.
 */
export class FakeModel {
  constructor() {
    this.requests = [];
  }

  /**
   * Decide the next reply for one chat completions request.
   *
   * :param body: The request body.
   * :return: {content} or {toolCalls: [{name, arguments}]}.
   */
  reply(body) {
    const messages = body.messages || [];
    const system = String(messages[0]?.content || "");
    const turn = FakeModel.currentTurn(messages);
    const tools = new Set((body.tools || []).map((tool) => tool.function.name));
    if (system.includes("planner on the Huddle website")) {
      return FakeModel.planner(turn, tools);
    }
    return FakeModel.seller(turn, tools);
  }

  /**
   * The current turn: the last user message and every tool result after it.
   *
   * :param messages: The request's messages.
   * :return: {user, results: [{name, value}]}.
   */
  static currentTurn(messages) {
    let start = messages.length - 1;
    while (start > 0 && messages[start].role !== "user") {
      start -= 1;
    }
    const names = new Map();
    const results = [];
    for (const message of messages.slice(start)) {
      for (const call of message.tool_calls || []) {
        names.set(call.id, call.function.name);
      }
      if (message.role === "tool") {
        let value = message.content;
        try {
          value = JSON.parse(message.content);
        } catch {
          // Partner replies can be plain text.
        }
        results.push({ name: names.get(message.tool_call_id) || message.name || "", value: value, text: String(message.content) });
      }
    }
    return { user: String(messages[start]?.content || ""), results: results };
  }

  /**
   * The last result of one tool in this turn.
   *
   * :param turn: The current turn.
   * :param name: The tool name.
   * :return: The result's value, or undefined.
   */
  static last(turn, name) {
    return [...turn.results].reverse().find((result) => result.name === name)?.value;
  }

  /**
   * Huddle's planner, following its instructions.
   *
   * :param turn: The current turn.
   * :param tools: The tool names on offer.
   * :return: The reply.
   */
  static planner(turn, tools) {
    const done = turn.results.map((result) => result.name);
    const settle = FakeModel.last(turn, "website_settle_trip");
    if (settle) {
      const result = settle.result || settle;
      return { content: `${result.summary || result.reason} ${result.suggestion || ""} ${result.bids ? `Bids: ${result.bids.join("; ")}.` : ""} ${result.shares ? `Shares: ${result.shares.join(", ")}.` : ""}`.trim() };
    }
    const lock = FakeModel.last(turn, "website_lock_trip");
    if (lock) {
      return { content: lock.status === "succeeded" ? `Deal ${lock.result.reference} is locked.` : "The deal was not locked." };
    }
    const sellerResults = turn.results.filter((result) => !result.name.startsWith("website_"));
    if (sellerResults.length) {
      const codes = [...new Set(sellerResults.flatMap((result) => result.text.match(CODE) || []))];
      if (/book/i.test(turn.user)) {
        const references = sellerResults.flatMap((result) => result.text.match(/\b(LF|DS|SS)-[0-9A-Z]{4}\b/g) || []);
        return { content: `Booked: ${[...new Set(references)].join(", ")}.` };
      }
      return { toolCalls: [{ name: "website_settle_trip", arguments: { offer_codes: codes } }] };
    }
    const plan = FakeModel.last(turn, "website_plan_round");
    if (plan) {
      const result = plan.result || plan;
      if (!result.ok) {
        return { content: `${result.reason} ${result.suggestion || ""}` };
      }
      return { toolCalls: result.requests.map((request) => ({ name: request.tool, arguments: { request: request.request } })) };
    }
    const state = FakeModel.last(turn, "website_get_huddle_state");
    if (state) {
      const next = (state.result || state).next || {};
      if (next.plan_round) {
        return { toolCalls: [{ name: "website_plan_round", arguments: next.plan_round }] };
      }
      if (/lock/i.test(turn.user) && tools.has("website_lock_trip")) {
        return { toolCalls: [{ name: "website_lock_trip", arguments: {} }] };
      }
      if (next.requests?.length) {
        return { toolCalls: next.requests.map((request) => ({ name: request.tool, arguments: { request: request.request } })) };
      }
      return { content: "There is nothing to do next yet." };
    }
    if (/plan/i.test(turn.user) && !done.length) {
      return { toolCalls: [{ name: "website_plan_round", arguments: { start_date: "coming_friday", nights: 2 } }] };
    }
    if (/(suggest|bid|lock|book)/i.test(turn.user)) {
      return { toolCalls: [{ name: "website_get_huddle_state", arguments: {} }] };
    }
    return { content: "I can plan a Lantern Isle trip for your group." };
  }

  /**
   * A seller desk, following its instructions.
   *
   * :param turn: The current turn.
   * :param tools: The tool names on offer.
   * :return: The reply.
   */
  static seller(turn, tools) {
    const answer = FakeModel.last(turn, "website_quote") || FakeModel.last(turn, "website_answer_bid");
    if (answer) {
      const result = answer.result || answer;
      return { content: result.offerCode ? `Offer code: ${result.offerCode}. ${result.total || ""} ${result.reason || result.decision || ""}`.trim() : `Sorry: ${result.reason}` };
    }
    const booking = FakeModel.last(turn, "website_book_for_group");
    if (booking) {
      const result = booking.result || booking;
      return { content: result.ok ? `Booked, reference ${result.reference}: ${result.summary}` : `Not booked: ${result.reason || booking.status}` };
    }
    const text = turn.user;
    const code = (text.match(CODE) || [])[0];
    const bid = /Bid ₹(\d+)/.exec(text);
    if (bid && code && tools.has("website_answer_bid")) {
      return { toolCalls: [{ name: "website_answer_bid", arguments: { offer_code: code, bid_total: Number(bid[1]) } }] };
    }
    if (/^Book offer/i.test(text) && code && tools.has("website_book_for_group")) {
      return { toolCalls: [{ name: "website_book_for_group", arguments: { offer_code: code } }] };
    }
    const dates = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
    const count = (word) => Number((new RegExp(`(\\d+) ${word}`).exec(text) || [0, 0])[1]);
    if (/passengers/.test(text)) {
      const times = text.match(/\b\d{2}:\d{2}\b/g) || [];
      return { toolCalls: [{ name: "website_quote", arguments: { out_date: dates[0], out_time: times[0], back_date: dates[1], back_time: times[1], passengers: count("passengers") } }] };
    }
    if (/check-in/.test(text)) {
      return { toolCalls: [{ name: "website_quote", arguments: { checkin: dates[0], nights: count("nights"), sea_view_twin: count("sea_view_twin"), garden_twin: count("garden_twin"), bunk_room: count("bunk_room") } }] };
    }
    if (/days from/.test(text)) {
      return { toolCalls: [{ name: "website_quote", arguments: { start: dates[0], days: count("days"), twin_scooter: count("twin_scooter"), ebike: count("ebike") } }] };
    }
    return { content: "I can quote, answer bids and book." };
  }
}

/**
 * Start the fake provider.
 *
 * :param port: The port on 127.0.0.1.
 * :return: {server, model}.
 */
export function startFakeLlm(port) {
  const model = new FakeModel();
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
      const reply = model.reply(body);
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      const chunk = (delta, finish = null) => response.write(`data: ${JSON.stringify({ model: "fake-model", choices: [{ index: 0, delta: delta, finish_reason: finish }] })}\n\n`);
      if (reply.toolCalls) {
        reply.toolCalls.forEach((call, index) => chunk({ tool_calls: [{ index: index, id: `call_${Date.now()}_${index}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] }));
        chunk({}, "tool_calls");
      } else {
        chunk({ content: reply.content });
        chunk({}, "stop");
      }
      response.end("data: [DONE]\n\n");
    });
  });
  server.listen(port, "127.0.0.1");
  return { server, model };
}

if (process.argv[1] && process.argv[1].endsWith("fake-llm.mjs")) {
  startFakeLlm(Number(process.argv[2] || 9099));
  console.log("Fake LLM on http://127.0.0.1:" + (process.argv[2] || 9099) + "/v1");
}
