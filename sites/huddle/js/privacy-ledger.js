// The privacy ledger: a live record of everything that leaves Huddle's page for an AI
// model, and a check of each message against the sealed budgets.
//
// It watches the page's own requests (it wraps fetch and passes every request on
// unchanged). For each request to a chat completions endpoint it records which agent
// asked (Huddle's planner or a seller's desk, whose agents run in this page on the
// visitor's model), what that agent was asked, and whether the body held any friend's
// budget, in any way of writing the number. It sends nothing anywhere itself.

/**
 * Watches model requests and checks them for budgets.
 */
export class PrivacyLedger {
  /** The most entries kept. */
  static MAX_ENTRIES = 300;

  /**
   * :param budgets: A function that returns the sealed budgets, as whole rupees.
   */
  constructor(budgets) {
    this.budgets = budgets;
    this.entries = [];
    this.listeners = new Set();
  }

  /**
   * Every way a budget might be written: 6000, 6,000 (en-IN and en-US), 6.000.
   *
   * :param amount: Whole rupees.
   * :return: Regular expressions that match the amount and not a longer number.
   */
  static patterns(amount) {
    const forms = new Set([String(amount), amount.toLocaleString("en-IN"), amount.toLocaleString("en-US"), amount.toLocaleString("de-DE")]);
    return [...forms].map((form) => new RegExp(`(?<![\\d.,])${form.replace(/[.,]/g, (char) => `\\${char}`)}(?![\\d]|[.,]\\d)`));
  }

  /**
   * The budgets found in a text.
   *
   * :param text: The text.
   * :param budgets: The budgets.
   * :return: The budgets found.
   */
  static leaks(text, budgets) {
    return budgets.filter((amount) => amount >= 100 && PrivacyLedger.patterns(amount).some((pattern) => pattern.test(text)));
  }

  /**
   * Which agent sent a chat completions request, from its system message.
   *
   * :param body: The parsed request body.
   * :return: The agent's label.
   */
  static agentOf(body) {
    const system = String(body.messages?.find((message) => message.role === "system")?.content || "");
    if (/planner on the/i.test(system)) {
      return "Huddle's planner";
    }
    for (const [pattern, label] of [[/Lantern Ferry/i, "Lantern Ferry's desk"], [/Driftwood/i, "Driftwood Stays' desk"], [/Sea Sprite/i, "Sea Sprite's desk"]]) {
      if (pattern.test(system)) {
        return label;
      }
    }
    return "Another agent";
  }

  /**
   * What the agent was asked: the last user message, shortened.
   *
   * :param body: The parsed request body.
   * :return: The text.
   */
  static askOf(body) {
    const user = [...(body.messages || [])].reverse().find((message) => message.role === "user");
    const text = typeof user?.content === "string" ? user.content : JSON.stringify(user?.content || "");
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  }

  /**
   * Record one request body sent to a host.
   *
   * :param host: The host the request went to.
   * :param raw: The request body text.
   * :return: The entry, or null when the body is not a chat completions request.
   */
  record(host, raw) {
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!Array.isArray(body?.messages)) {
      return null;
    }
    const entry = {
      at: new Date().toISOString(),
      host: host,
      agent: PrivacyLedger.agentOf(body),
      asked: PrivacyLedger.askOf(body),
      chars: raw.length,
      tools: (body.tools || []).length,
      leaks: PrivacyLedger.leaks(raw, this.budgets()).length,
    };
    this.entries.push(entry);
    this.entries.splice(0, Math.max(0, this.entries.length - PrivacyLedger.MAX_ENTRIES));
    for (const listener of this.listeners) {
      listener(entry, body);
    }
    return entry;
  }

  /**
   * Totals for the page.
   *
   * :return: {messages, chars, leaks, byAgent}.
   */
  totals() {
    const byAgent = {};
    for (const entry of this.entries) {
      byAgent[entry.agent] = (byAgent[entry.agent] || 0) + 1;
    }
    return {
      messages: this.entries.length,
      chars: this.entries.reduce((sum, entry) => sum + entry.chars, 0),
      leaks: this.entries.reduce((sum, entry) => sum + entry.leaks, 0),
      byAgent: byAgent,
    };
  }

  /**
   * Watch the page's requests. Each request goes on exactly as it was.
   *
   * :param scope: The page's global object.
   */
  install(scope = globalThis) {
    if (scope.__huddleLedger) {
      return;
    }
    scope.__huddleLedger = this;
    const realFetch = scope.fetch.bind(scope);
    scope.fetch = (input, init) => {
      try {
        const url = new URL(typeof input === "string" ? input : input?.url || String(input), scope.location.href);
        if (/\/chat\/completions$/.test(url.pathname) && typeof init?.body === "string") {
          this.record(url.host, init.body);
        }
      } catch {
        // The ledger never stops a request.
      }
      return realFetch(input, init);
    };
  }
}
