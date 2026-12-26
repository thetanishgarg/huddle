// Mounts the browser runtime's assistant in a page, with the site's own confirmation
// dialog for irreversible actions. Adapted from the agentify-website skill's
// templates/site.js (Apache-2.0, cognizant-ai-labs/agentic-web), made configurable so
// every Huddle site shares it. Each site's site.js configures and starts it.
// Copied into each site's js/shared/ folder by scripts/build.mjs.
import { ScriptedModel } from "./scripted-model.js";

/**
 * Boots the runtime in the page's assistant section and owns its dialogs.
 */
export class AssistantMount {
  /** The first chat message once the visitor has a key. Set by site.js. */
  static GREETING = "";

  /**
   * The dialog's words for each irreversible action, by action name: {title, sentence,
   * confirm, decline}. Set by site.js.
   */
  static DIALOGS = {};

  /**
   * Readable details for an irreversible action, from the page's own read-only check.
   * Set by site.js: (action, args) => details by label, {refusal: reason}, or
   * {approvals: [labels], ...details} for a dialog where each named person ticks a box.
   */
  static reviewDetails = () => ({});

  /** Prompts the page's "try this" buttons send. Set by site.js. */
  static PROMPTS = [];

  /** True to offer the scripted demo model, for visitors without an API key. Set by site.js. */
  static DEMO_MODEL = false;

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :param siteBase: The folder of the site, which holds agent-manifest.json.
   * :return: The runtime engine, or null when boot failed.
   */
  static async start(siteBase) {
    const status = document.querySelector("#assistant-status");
    try {
      // Answers requests to this site's scripted demo model inside the tab; nothing else changes.
      ScriptedModel.install();
      const { boot } = await import(new URL("runtime/index.js", siteBase).href);
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "The assistant needs an AI model. Open “AI model settings” below and connect one: it takes about 20 seconds."
        : "Assistant connected.";
      document.body.classList.toggle("assistant-needs-key", needsKey);
      if (!needsKey) {
        AssistantMount.greet();
      }
      AssistantMount.wirePrompts();
      if (AssistantMount.DEMO_MODEL) {
        AssistantMount.offerDemo(booted.engine, siteBase, needsKey);
      }
      return booted.engine;
    } catch (error) {
      // The page keeps working without the assistant.
      status.textContent = "The assistant could not load. You can still use this page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Tell whether the chat needs the visitor's key, as the runtime's own badge does.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Offer the scripted demo model, or say plainly that it is the one answering.
   *
   * :param engine: The runtime's engine.
   * :param siteBase: The site's folder address.
   * :param needsKey: True when no model is connected yet.
   */
  static offerDemo(engine, siteBase, needsKey) {
    const router = ScriptedModel.router(siteBase);
    const active = !needsKey && String(engine.top?.llm?.baseUrl || "").replace(/\/$/, "") === router;
    const box = document.createElement("div");
    box.id = "demo-model";
    box.className = active ? "demo-model on" : "demo-model";
    const text = document.createElement("p");
    const lead = document.createElement("strong");
    if (active) {
      lead.textContent = "Scripted demo model on. ";
      text.append(lead, "It isn't an AI: it follows fixed rules in this tab, so use the five buttons above. Everything else is the real thing. To use a real model, connect one in AI model settings below.");
      box.append(text);
    } else {
      lead.textContent = "No API key? ";
      text.append(lead, "Try the whole flow with the scripted demo model. It runs in this tab and isn't an AI: it follows fixed rules and only answers the five buttons above. The seller sites, consent cards, arbiter, approvals and booking windows are all real.");
      const button = document.createElement("button");
      button.type = "button";
      button.id = "use-demo-model";
      button.textContent = "Use the scripted demo model";
      button.addEventListener("click", AssistantMount.useDemo.bind(null, router));
      box.append(text, button);
    }
    document.querySelector("#assistant-status")?.before(box);
  }

  /**
   * Connect the scripted demo model through the runtime's own settings form, which
   * saves it for this tab and reloads the page.
   *
   * :param router: The demo model's router address.
   */
  static useDemo(router) {
    for (const selector of ["details.ns-settings", "details.ns-settings-advanced"]) {
      const details = document.querySelector(selector);
      if (details) {
        details.open = true;
      }
    }
    const values = { "#ns-router": router, "#ns-model": ScriptedModel.MODEL, "#ns-key": ScriptedModel.KEY };
    for (const [selector, value] of Object.entries(values)) {
      const field = document.querySelector(selector);
      if (field) {
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    document.querySelector("#ns-apply")?.click();
  }

  /**
   * Replace the runtime's general first message with GREETING.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first && AssistantMount.GREETING) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Make each [data-prompt] button put its prompt in the chat and send it.
   */
  static wirePrompts() {
    for (const button of document.querySelectorAll("[data-prompt]")) {
      button.addEventListener("click", AssistantMount.sendPrompt.bind(null, button));
    }
  }

  /**
   * Send one prompt button's text, as if the visitor typed it.
   *
   * :param button: The button with a data-prompt attribute.
   */
  static sendPrompt(button) {
    const input = document.querySelector("#ns-input");
    if (!input) {
      return;
    }
    input.value = button.dataset.prompt;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
    const send = document.querySelector("#ns-send");
    if (send && !send.disabled) {
      send.click();
    }
    document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /**
   * Ask the visitor to confirm actions before they run. This page's own actions in
   * DIALOGS get this page's dialog; anything else gets the runtime's.
   *
   * :param items: The actions waiting for confirmation.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason when its own check refuses, or when a chat form
   *   bundles one of DIALOGS' actions with others.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask, with the runtime's consent card, whether to contact a partner site, and add
   * the site's trust line to the card when the page knows one.
   *
   * :param info: What the card shows, such as the partner's label, host and request.
   * :return: "allow", "always" or "decline".
   */
  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.decorateConsentCard(info);
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the newest consent card for screen readers, add the page's trust line for the
   * partner, and move focus to the card's title when focus is in the chat.
   *
   * :param info: The consent card's information.
   */
  static decorateConsentCard(info) {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const trust = AssistantMount.trustLine?.(info);
    if (trust && !card.querySelector(".consent-trust")) {
      const line = document.createElement("p");
      line.className = "consent-trust";
      line.textContent = trust;
      title.after(line);
    }
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action.
   *
   * :param item: The action waiting for confirmation.
   * :return: The dialog's words, details, approvals, exact call and any refusal.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    const { refusal, approvals, ...readable } = details;
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: readable,
      approvals: approvals || [],
      refusal: refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Open the confirmation dialog. When it lists approvals, the confirm button stays off
   * until every named person has ticked their box.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    const boxes = [];
    if (content.approvals.length) {
      const group = document.createElement("fieldset");
      group.className = "approvals";
      const legend = document.createElement("legend");
      legend.textContent = "Each friend approves their share";
      group.append(legend);
      for (const label of content.approvals) {
        const row = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.addEventListener("change", () => {
          confirmButton.disabled = !boxes.every((each) => each.checked);
        });
        boxes.push(box);
        row.append(box, document.createTextNode(` ${label}`));
        group.append(row);
      }
      dialog.append(group);
      confirmButton.disabled = true;
    }
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    if (!entries.length) {
      exact.open = true;
    }
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm" && boxes.every((each) => each.checked));
    });
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Put focus back in the chat input when a dialog left it on the page body.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}
