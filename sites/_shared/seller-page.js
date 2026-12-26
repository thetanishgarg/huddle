// The page object of a Huddle-ready seller site: one per page, created at startup and
// exported, so the page's own forms and the assistant's actions use the same methods and
// the same rules. The constructor touches no DOM, so Node tests can import it.
// Copied into each site's js/shared/ folder by scripts/build.mjs.
import { Ledger } from "./ledger.js";
import { SellerActions } from "./seller-actions.js";
import { rupees } from "./money.js";

/**
 * Renders a seller's facts, its offer form and its bookings, and runs its operations.
 */
export class SellerPage {
  /**
   * Make the page object.
   *
   * :param rules: The seller's rules class.
   * :param options: {renderFacts(facts, container, el), prefill(form, facts), bookLabel}.
   */
  constructor(rules, options) {
    this.rules = rules;
    this.options = options;
    this.ledger = new Ledger(rules.ID);
    this.lastOffer = null;
  }

  /**
   * Make an element with text, an optional class and attributes.
   *
   * :param tag: The tag name.
   * :param text: The text, or "".
   * :param className: The class, or "".
   * :param attributes: Attributes to set.
   * :return: The element.
   */
  static el(tag, text = "", className = "", attributes = {}) {
    const element = document.createElement(tag);
    if (text) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    return element;
  }

  /**
   * Render the page: facts, the offer form and this browser's bookings.
   */
  start() {
    this.renderFacts();
    this.buildQuoteForm();
    this.renderBookings();
    this.showLinkedOffer();
    document.querySelector("#clear-bookings")?.addEventListener("click", () => {
      this.ledger.clear();
      this.renderBookings();
      this.renderFacts();
    });
  }

  /**
   * Show the offer named in the page's address, as when Huddle links a visitor here
   * with ?offer=<code> to book it on this site.
   */
  showLinkedOffer() {
    const code = new URLSearchParams(location.search).get("offer");
    if (!code) {
      return;
    }
    const check = this.rules.checkBooking(code, this.ledger);
    const panel = document.querySelector("#offer-panel");
    if (!check.ok) {
      panel.hidden = false;
      panel.replaceChildren(SellerPage.el("h3", "That offer can't be booked"), SellerPage.el("p", check.reason));
      return;
    }
    this.showOffer({ available: true, offerCode: check.offer.code, total: rupees(check.offer.total), decision: "The offer your group agreed on Huddle.", lines: check.lines });
  }

  /**
   * The page's links, for answers that send a visitor here.
   *
   * :return: Links by name.
   */
  links() {
    const base = new URL("../../", import.meta.url).href;
    return {
      thisSite: base,
      getAnOffer: new URL("./#offer", base).href,
      huddle: document.querySelector("#huddle-link")?.href || "",
    };
  }

  /**
   * The state the assistant reads: public facts, the last offer shown on this page and
   * this browser's bookings, without anyone's email.
   *
   * :return: Plain data.
   */
  getState() {
    return {
      ...this.rules.facts(this.ledger),
      links: typeof document === "undefined" ? {} : this.links(),
      offerOnThisPage: this.lastOffer,
      bookingsInThisBrowser: this.ledger.all().map((booking) => ({ reference: booking.reference, code: booking.code, total: rupees(booking.total) })),
    };
  }

  /**
   * Render the seller's facts with its own renderer.
   */
  renderFacts() {
    const container = document.querySelector("#facts");
    if (container) {
      container.replaceChildren();
      this.options.renderFacts(this.rules.facts(this.ledger), container, SellerPage.el);
    }
  }

  /**
   * Build the offer form from the quote action's own schema, so the form and the
   * assistant take the same fields.
   */
  buildQuoteForm() {
    const form = document.querySelector("#quote-form");
    if (!form) {
      return;
    }
    const schema = this.rules.QUOTE_SCHEMA;
    const grid = SellerPage.el("div", "", "form-grid");
    for (const [name, property] of Object.entries(schema.properties)) {
      const wrap = SellerPage.el("div", "", "field");
      const id = `quote-${name}`;
      const label = SellerPage.el("label", SellerPage.labelOf(name), "", { for: id });
      let input;
      if (property.enum) {
        input = SellerPage.el("select", "", "", { id: id, name: name });
        for (const value of property.enum) {
          input.append(new Option(value, value));
        }
      } else {
        input = SellerPage.el("input", "", "", { id: id, name: name });
        if (property.type === "integer") {
          input.type = "number";
          input.min = String(property.minimum ?? 0);
          input.max = String(property.maximum ?? 99);
          input.value = schema.required.includes(name) ? "1" : "0";
        } else {
          input.type = "date";
        }
      }
      wrap.append(label, input);
      grid.append(wrap);
    }
    const error = SellerPage.el("p", "", "field-error", { id: "quote-error", role: "alert" });
    error.hidden = true;
    const submit = SellerPage.el("button", "Get an offer code", "", { type: "submit" });
    form.replaceChildren(grid, error, submit);
    this.options.prefill?.(form, this.rules.facts(this.ledger));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const args = {};
      for (const [name, property] of Object.entries(schema.properties)) {
        const value = form.elements[name].value;
        if (value === "") {
          continue;
        }
        args[name] = property.type === "integer" ? Number(value) : value;
      }
      const result = this.quote(args);
      error.hidden = result.ok !== false;
      error.textContent = result.ok === false ? result.reason : "";
    });
  }

  /**
   * A readable label for a quote field name.
   *
   * :param name: The field name, such as "out_date".
   * :return: The label.
   */
  static labelOf(name) {
    const words = {
      out_date: "Sailing to the island",
      out_time: "Leaves at",
      back_date: "Sailing back",
      back_time: "Leaves at",
      passengers: "Passengers",
      checkin: "Check-in",
      nights: "Nights",
      sea_view_twin: "Sea-view Twin rooms",
      garden_twin: "Garden Twin rooms",
      bunk_room: "Bunk Rooms",
      start: "Pick-up date",
      days: "Days",
      twin_scooter: "Twin-seat scooters",
      ebike: "E-bikes",
    };
    return words[name] || name;
  }

  /**
   * Price a request from the page's form and show the offer.
   *
   * :param args: The quote action's arguments.
   * :return: The seller's quote result.
   */
  quote(args) {
    const result = this.rules.quote(this.rules.fromArgs(args), this.ledger);
    if (result.ok) {
      this.showOffer(result);
    }
    return result;
  }

  /**
   * Show an offer on the page, with a bid box and a booking form.
   *
   * :param result: A quote or bid result.
   */
  showOffer(result) {
    const panel = document.querySelector("#offer-panel");
    if (!panel) {
      return;
    }
    this.lastOffer = { offerCode: result.offerCode, total: result.total || "", available: result.available };
    const el = SellerPage.el;
    panel.hidden = false;
    panel.replaceChildren();
    if (!result.available) {
      panel.append(el("h3", "We can't supply that"), el("p", result.reason), el("p", result.offerCode, "code-line"));
      return;
    }
    panel.append(el("h3", `Your offer: ${result.total}`));
    if (result.decision && result.decision !== "List price.") {
      panel.append(el("p", result.decision, "decision"));
    }
    const lines = el("ul");
    for (const line of result.lines) {
      lines.append(el("li", line));
    }
    panel.append(lines, el("p", result.offerCode, "code-line", { title: "Offer code: every term and the total" }));
    const bid = el("form", "", "inline-form");
    bid.append(el("label", "Make an offer for the whole booking (₹)", "", { for: "bid-total" }), el("input", "", "", { id: "bid-total", name: "bid", type: "number", min: "0" }), el("button", "Send bid", "secondary", { type: "submit" }));
    bid.addEventListener("submit", (event) => {
      event.preventDefault();
      const answer = this.answerBid({ offer_code: result.offerCode, bid_total: Number(bid.elements.bid.value) });
      if (answer.ok) {
        this.showOffer(answer);
      }
    });
    const book = el("form", "", "book-form");
    const nameId = "book-name";
    const emailId = "book-email";
    book.append(
      el("h4", "Book it"),
      el("label", "Name", "", { for: nameId }), el("input", "", "", { id: nameId, name: "name", autocomplete: "name", maxlength: "80" }),
      el("label", "Email", "", { for: emailId }), el("input", "", "", { id: emailId, name: "email", type: "email", autocomplete: "email", maxlength: "120" }),
      el("p", "", "field-error", { id: "book-error", role: "alert" }),
      el("button", this.options.bookLabel, "", { type: "submit" }),
    );
    book.querySelector(".field-error").hidden = true;
    book.addEventListener("submit", (event) => {
      event.preventDefault();
      const done = this.bookOffer({ offer_code: result.offerCode, name: book.elements.name.value, email: book.elements.email.value });
      const error = book.querySelector(".field-error");
      error.hidden = done.ok;
      error.textContent = done.ok ? "" : done.reason;
    });
    panel.append(bid, book);
  }

  /**
   * Answer a bid with the seller's rules, the same code the assistant's answer_bid runs.
   *
   * :param args: {offer_code, bid_total}.
   * :return: The answer.
   */
  answerBid(args) {
    return SellerActions.bid(this.rules, this.ledger, args);
  }

  /**
   * Book an offer code for the visitor, from the page's form or the assistant.
   *
   * :param args: {offer_code, name, email}.
   * :return: {ok, reference, summary} or {ok: false, reason}.
   */
  bookOffer(args) {
    const done = this.rules.book(args.offer_code, { name: args.name, email: args.email }, this.ledger);
    if (done.ok && typeof document !== "undefined") {
      const panel = document.querySelector("#offer-panel");
      if (panel) {
        panel.replaceChildren(SellerPage.el("h3", `Booked: ${done.reference}`), SellerPage.el("p", done.summary));
      }
      this.lastOffer = null;
      this.renderBookings();
      this.renderFacts();
    }
    return done;
  }

  /**
   * Render this browser's bookings.
   */
  renderBookings() {
    const list = document.querySelector("#bookings-list");
    if (!list) {
      return;
    }
    const bookings = this.ledger.all();
    list.replaceChildren();
    if (!bookings.length) {
      list.append(SellerPage.el("li", "No bookings in this browser yet.", "muted"));
      return;
    }
    for (const booking of bookings) {
      list.append(SellerPage.el("li", `${booking.reference}: ${rupees(booking.total)}, offer ${booking.code}`));
    }
  }
}

