// A booking another agent site asks for, made in a window on the seller's own site.
// Adapted from the agentify-website skill's templates/bridge/write-window.js
// (Apache-2.0, cognizant-ai-labs/agentic-web).
//
// When Huddle (or any allowed site) asks a seller to book an offer code, the partner's
// runtime opens this seller's bridge in a window the visitor sees. This module checks
// the code with the seller's own rules, shows what will be booked and what it costs,
// and takes the visitor's own details here, so they never pass through any AI model.
// The calling assistant gets back only the booking reference and what was booked.
// Copied into each site's js/shared/ folder by scripts/build.mjs.
import { Ledger } from "./ledger.js";

/**
 * A seller's shared booking, built from its rules class.
 */
export class BookingWindow {
  /**
   * Describe the shared write for one seller.
   *
   * :param rules: The seller's rules class, with ID, NAME, checkBooking, detailErrors and book.
   * :param callers: The sites allowed to ask for it, as exact origins. Never "*".
   * :param options: {confirmLabel, heading}.
   * :return: The action definition.
   */
  static definition(rules, callers, options) {
    return {
      name: "book_for_group",
      description: `Book one ${rules.NAME} offer code for the visitor, when another site's assistant asks. A window opens on ${rules.NAME}'s site, where the visitor checks the booking and types their own name and email, so never ask for them. It returns once the visitor has confirmed or cancelled there. Returns the booking reference and what was booked, or ok false with the reason, such as the visitor cancelling.`,
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: callers,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offer_code"],
        properties: {
          offer_code: { type: "string", minLength: 20, maxLength: 80, description: `The ${rules.NAME} offer code to book (HUD1-${rules.ID}-...), copied exactly.` },
        },
      },
      execute: (args, context) => BookingWindow.start(rules, options, args, context),
    };
  }

  /**
   * Check the code with the seller's rules, then ask the visitor in this window.
   *
   * :param rules: The seller's rules class.
   * :param options: {confirmLabel, heading}.
   * :param args: {offer_code}.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static start(rules, options, args, context) {
    const ledger = new Ledger(rules.ID);
    const check = rules.checkBooking(args.offer_code, ledger);
    if (!check.ok) {
      return { ok: false, reason: check.reason };
    }
    const state = {
      rules: rules,
      options: options,
      ledger: ledger,
      code: check.offer.code,
      lines: check.lines,
      caller: BookingWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(BookingWindow.showForm.bind(null, state));
  }

  /**
   * Show what will be booked and the details form, and wait for the visitor.
   *
   * :param state: The window's state.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `${state.rules.NAME}: confirm your booking`;
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../../styles.css", import.meta.url).href;
    document.head.append(sheet);
    document.body.classList.add("booking-window");
    const header = BookingWindow.element("header", "", "site-header");
    header.append(BookingWindow.element("span", state.rules.NAME, "brand"));
    const box = BookingWindow.element("main", "", "window-main");
    const intro = BookingWindow.element("section", "", "intro");
    intro.append(
      BookingWindow.element("h1", state.options.heading),
      BookingWindow.element("p", `The assistant on ${state.caller} asked ${state.rules.NAME} to book this for your group. Check it, then type your details here, not in the chat. The chat gets only the booking reference, not your details.`),
    );
    const card = BookingWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are booking");
    for (const line of state.lines) {
      card.append(BookingWindow.element("p", line));
    }
    card.append(BookingWindow.element("p", `Offer code: ${state.code}`, "code-line"));
    box.append(intro, card, BookingWindow.form(state, box));
    document.body.append(header, box);
    state.form.elements.name.focus();
  }

  /**
   * Make the details form, with the confirm button and Cancel.
   *
   * :param state: The window's state. The form and its error lines are stored on it.
   * :param box: The window's content, replaced once the visitor confirms or cancels.
   * :return: The form.
   */
  static form(state, box) {
    const form = BookingWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = { request: BookingWindow.message("request") };
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(BookingWindow.element("legend", "Your details"));
    for (const field of [
      { name: "name", label: "Name for the booking", type: "text", autocomplete: "name", maxLength: 80 },
      { name: "email", label: "Email for the confirmation", type: "email", autocomplete: "email", maxLength: 120 },
    ]) {
      const wrap = BookingWindow.element("div", "", "field");
      const label = BookingWindow.element("label", field.label);
      label.htmlFor = `book-${field.name}`;
      const input = document.createElement("input");
      Object.assign(input, { id: `book-${field.name}`, name: field.name, type: field.type, autocomplete: field.autocomplete, maxLength: field.maxLength, required: true });
      state.messages[field.name] = BookingWindow.message(field.name);
      input.setAttribute("aria-describedby", state.messages[field.name].id);
      wrap.append(label, input, state.messages[field.name]);
      fieldset.append(wrap);
    }
    const confirmButton = BookingWindow.element("button", state.options.confirmLabel);
    confirmButton.type = "submit";
    const cancelButton = BookingWindow.element("button", "Don't book", "secondary");
    cancelButton.type = "button";
    const actions = BookingWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", BookingWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", BookingWindow.cancel.bind(null, state, box));
    return form;
  }

  /**
   * Check the details with the seller's rules, and book when they pass.
   *
   * :param state: The window's state.
   * :param box: The window's content.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const details = { name: state.form.elements.name.value, email: state.form.elements.email.value };
    const errors = state.rules.detailErrors(details);
    BookingWindow.showErrors(state, errors);
    if (Object.keys(errors).length) {
      return;
    }
    const done = state.rules.book(state.code, details, state.ledger);
    if (!done.ok) {
      BookingWindow.showErrors(state, { request: done.reason });
      return;
    }
    state.done = true;
    const confirmation = BookingWindow.element("section", "", "panel confirmation");
    confirmation.append(
      BookingWindow.element("h2", "Booked"),
      BookingWindow.element("p", done.summary),
      BookingWindow.element("p", `Your reference is ${done.reference}. This window closes now, and the chat on ${state.caller} shows the reference too.`),
    );
    box.replaceChildren(confirmation);
    state.resolve({
      ok: true,
      reference: done.reference,
      summary: done.summary,
      note: "Booked. The visitor checked it and typed their details in the seller's window, which has now closed.",
    });
  }

  /**
   * Show each error under its field and focus the first one.
   *
   * :param state: The window's state.
   * :param errors: Errors by field name, empty when all is fine.
   */
  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  /**
   * End the action without a booking, after the visitor clicks "Don't book".
   *
   * :param state: The window's state.
   * :param box: The window's content.
   */
  static cancel(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const notice = BookingWindow.element("section", "", "panel");
    notice.append(
      BookingWindow.element("h2", "Not booked"),
      BookingWindow.element("p", `Nothing was booked. This window closes now, and the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({ ok: false, reason: `The visitor chose not to book in ${state.rules.NAME}'s window. Nothing was booked.` });
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin, if any.
   * :return: The host, or "another site".
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "".
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Make a hidden error line.
   *
   * :param name: The field's name, for the line's id.
   * :return: The element.
   */
  static message(name) {
    const line = BookingWindow.element("p", "", "field-error");
    line.id = `book-${name}-error`;
    line.hidden = true;
    return line;
  }
}
