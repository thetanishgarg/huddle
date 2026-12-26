// The scripted demo model: a stand-in for an AI model, so anyone can try the whole
// Huddle flow on the live site without an API key. It is not an AI. It plays Huddle's
// planner and the three seller desks by fixed rules, the way their instructions ask, and
// it only follows the five prompt buttons on Huddle's page. Everything else is real: the
// runtime, the partner calls to the seller networks, the consent cards, the arbiter, the
// approvals and the booking windows.
//
// It runs inside the visitor's own browser tab. install() answers the runtime's model
// requests to <site>/demo-model/v1/ (the OpenAI chat completions API, streamed), so
// nothing is sent anywhere. The browser test uses the same module.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

const CODE = /HUD1-[A-Z]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[QACX]\d{1,7}-[0-9A-Z]{4}/gi;

/**
 * Plays the agents.
 */
export class ScriptedModel {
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
    const turn = ScriptedModel.currentTurn(messages);
    const tools = new Set((body.tools || []).map((tool) => tool.function.name));
    if (system.includes("planner on the Huddle website")) {
      return ScriptedModel.planner(turn, tools);
    }
    return ScriptedModel.seller(turn, tools);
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
    const settle = ScriptedModel.last(turn, "website_settle_trip");
    if (settle) {
      const result = settle.result || settle;
      return { content: `${result.summary || result.reason} ${result.suggestion || ""} ${result.bids ? `Bids: ${result.bids.join("; ")}.` : ""} ${result.shares ? `Shares: ${result.shares.join(", ")}.` : ""}`.trim() };
    }
    const lock = ScriptedModel.last(turn, "website_lock_trip");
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
    const plan = ScriptedModel.last(turn, "website_plan_round");
    if (plan) {
      const result = plan.result || plan;
      if (!result.ok) {
        return { content: `${result.reason} ${result.suggestion || ""}` };
      }
      return { toolCalls: result.requests.map((request) => ({ name: request.tool, arguments: { request: request.request } })) };
    }
    const state = ScriptedModel.last(turn, "website_get_huddle_state");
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
      return { content: `There is nothing to do next yet. ${ScriptedModel.HELP}` };
    }
    if (/plan/i.test(turn.user) && !done.length) {
      return { toolCalls: [{ name: "website_plan_round", arguments: { start_date: "coming_friday", nights: 2 } }] };
    }
    if (/(suggest|bid|lock|book)/i.test(turn.user)) {
      return { toolCalls: [{ name: "website_get_huddle_state", arguments: {} }] };
    }
    return { content: ScriptedModel.HELP };
  }

  /**
   * A seller desk, following its instructions.
   *
   * :param turn: The current turn.
   * :param tools: The tool names on offer.
   * :return: The reply.
   */
  static seller(turn, tools) {
    const answer = ScriptedModel.last(turn, "website_quote") || ScriptedModel.last(turn, "website_answer_bid");
    if (answer) {
      const result = answer.result || answer;
      return { content: result.offerCode ? `Offer code: ${result.offerCode}. ${result.total || ""} ${result.reason || result.decision || ""}`.trim() : `Sorry: ${result.reason}` };
    }
    const booking = ScriptedModel.last(turn, "website_book_for_group");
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

/** The model name shown in the settings. */
ScriptedModel.MODEL = "huddle-scripted-demo";
/** Any non-empty key other than "demo" lets the runtime start. It is never sent anywhere. */
ScriptedModel.KEY = "scripted-demo-no-key";
/** The path the runtime calls, under the site's own address. */
ScriptedModel.PATH = "demo-model/v1";
ScriptedModel.HELP = "I'm the scripted demo model, not an AI, so I only follow the five buttons above the chat: Plan our weekend, Try the suggested dates, Send the bids, Lock the deal and Book everything. To chat freely, connect a real model in AI model settings.";

/**
 * The demo model's router address for a site.
 *
 * :param siteBase: The site's folder address.
 * :return: The router address, ending in /demo-model/v1.
 */
ScriptedModel.router = (siteBase) => new URL(ScriptedModel.PATH, siteBase).href;

/**
 * True for a request to the demo model on this page's own origin.
 *
 * :param url: The request address.
 * :param origin: This page's origin.
 * :return: "chat", "models" or "".
 */
ScriptedModel.route = (url, origin) => {
  let parsed;
  try {
    parsed = new URL(url, origin);
  } catch {
    return "";
  }
  if (parsed.origin !== origin) {
    return "";
  }
  if (parsed.pathname.endsWith(`/${ScriptedModel.PATH}/chat/completions`)) {
    return "chat";
  }
  return parsed.pathname.endsWith(`/${ScriptedModel.PATH}/models`) ? "models" : "";
};

/**
 * The streamed reply, as the chat completions API sends it.
 *
 * :param reply: {content} or {toolCalls}.
 * :return: The server-sent events text.
 */
ScriptedModel.stream = (reply) => {
  const chunk = (delta, finish = null) => `data: ${JSON.stringify({ model: ScriptedModel.MODEL, choices: [{ index: 0, delta: delta, finish_reason: finish }] })}\n\n`;
  let text = "";
  if (reply.toolCalls) {
    reply.toolCalls.forEach((call, index) => {
      text += chunk({ tool_calls: [{ index: index, id: `call_${Date.now()}_${index}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] });
    });
    text += chunk({}, "tool_calls");
  } else {
    text += chunk({ content: reply.content });
    text += chunk({}, "stop");
  }
  return `${text}data: [DONE]\n\n`;
};

/**
 * Answer the runtime's requests to the demo model inside this page. Requests to any
 * other address go out as usual. Safe to call more than once.
 *
 * :param scope: The page's global object.
 * :return: The model, which records each request body.
 */
ScriptedModel.install = (scope = globalThis) => {
  if (scope.__huddleScriptedModel) {
    return scope.__huddleScriptedModel;
  }
  const model = new ScriptedModel();
  const realFetch = scope.fetch.bind(scope);
  scope.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url || String(input);
    const kind = ScriptedModel.route(url, scope.location.origin);
    if (!kind) {
      return realFetch(input, init);
    }
    if (kind === "models") {
      return new Response(JSON.stringify({ data: [{ id: ScriptedModel.MODEL }] }), { headers: { "Content-Type": "application/json" } });
    }
    const raw = typeof init.body === "string" ? init.body : await new Request(input, init).text();
    model.requests.push(raw);
    // A short pause, so the chat shows each step as it happens.
    await new Promise((resolve) => setTimeout(resolve, 350));
    const reply = model.reply(JSON.parse(raw || "{}"));
    return new Response(ScriptedModel.stream(reply), { headers: { "Content-Type": "text/event-stream" } });
  };
  scope.__huddleScriptedModel = model;
  return model;
};
