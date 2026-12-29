// The actions a Huddle-ready seller site offers, built from its own rules class.
// Each seller site's site-actions.js (its own page) and bridge/bridge-actions.js (what
// it shares with other agent sites) call this, so both offer the same reads with the
// same names and inputs. The rules class owns every business rule; this file only wraps
// it. Copied into each site's js/shared/ folder by scripts/build.mjs.
import { OfferCode } from "./offer-code.js";

/**
 * Builds a seller site's action definitions.
 */
export class SellerActions {
  /**
   * The read of the seller's public facts.
   *
   * :param rules: The seller's rules class.
   * :param facts: A function that returns the facts.
   * :param extra: Extra properties for the definition, such as availability.
   * :return: The action definition.
   */
  static facts(rules, facts, extra = {}) {
    return {
      name: "get_facts",
      description: `Read ${rules.NAME}'s public facts: what it offers, prices, rules, today's date and the page's links. Changes nothing. Call it before answering about prices, availability or rules.`,
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: facts,
      ...extra,
    };
  }

  /**
   * The read that prices a request and returns its offer code.
   *
   * :param rules: The seller's rules class, with QUOTE_SCHEMA, fromArgs and quote.
   * :param ledger: A function that returns the seller's ledger.
   * :param extra: Extra properties for the definition.
   * :return: The action definition.
   */
  static quote(rules, ledger, extra = {}) {
    return {
      name: "quote",
      description: `${rules.QUOTE_HELP} Returns offerCode (a HUD1 code holding every term and the total), the total and the lines; an X status means it can't be supplied, and reason says why. Books nothing. Give the offerCode back exactly.`,
      effect: "read",
      inputSchema: rules.QUOTE_SCHEMA,
      execute: (args) => rules.quote(rules.fromArgs(args), ledger()),
      ...extra,
    };
  }

  /**
   * The read that answers a bid on an offer code.
   *
   * :param rules: The seller's rules class.
   * :param ledger: A function that returns the seller's ledger.
   * :param extra: Extra properties for the definition.
   * :return: The action definition.
   */
  static answerBid(rules, ledger, extra = {}) {
    return {
      name: "answer_bid",
      description: `Answer a bid on one ${rules.NAME} offer code by ${rules.NAME}'s own rules: accept (status A), counter (C) or keep the list price (Q). Returns the new offerCode and the decision. Books nothing. Give the new offerCode back exactly.`,
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offer_code", "bid_total"],
        properties: {
          offer_code: { type: "string", minLength: 20, maxLength: 80, description: `The ${rules.NAME} offer code (HUD1-${rules.ID}-...) the bid is for, copied exactly.` },
          bid_total: { type: "integer", minimum: 0, maximum: 1000000, description: "The bid for the whole offer, in whole rupees." },
        },
      },
      execute: (args) => SellerActions.bid(rules, ledger(), args),
      ...extra,
    };
  }

  /**
   * Answer a bid through the seller's own quote rules.
   *
   * :param rules: The seller's rules class.
   * :param ledger: The seller's ledger.
   * :param args: {offer_code, bid_total}.
   * :return: The quote result for the bid, or {ok: false, reason}.
   */
  static bid(rules, ledger, args) {
    const offer = OfferCode.decode(args.offer_code);
    if (!offer.ok) {
      return { ok: false, reason: offer.reason };
    }
    if (offer.seller !== rules.ID) {
      return { ok: false, reason: `That code is from ${offer.sellerName}, not ${rules.NAME}.` };
    }
    if (offer.status === "X") {
      return { ok: false, reason: "That code records that this offer cannot be supplied, so there is nothing to bid on." };
    }
    return rules.quote({ ...rules.requestOf(offer), bidTotal: args.bid_total }, ledger);
  }

  /**
   * The irreversible booking of an offer code on the seller's own page.
   *
   * :param rules: The seller's rules class.
   * :param book: A function that books {offer_code, name, email} through the page.
   * :return: The action definition.
   */
  static bookOffer(rules, book) {
    return {
      name: "book_offer",
      description: `Book one ${rules.NAME} offer code for the visitor on this page. Call it only when the visitor asks to book, with the offer code and the name and email they gave in this chat. The browser asks the visitor to confirm first. Returns the booking reference, or ok false with ${rules.NAME}'s reason.`,
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offer_code", "name", "email"],
        properties: {
          offer_code: { type: "string", minLength: 20, maxLength: 80, description: "The offer code to book, copied exactly." },
          name: { type: "string", minLength: 1, maxLength: 80, description: "The name the visitor gave for the booking." },
          email: { type: "string", minLength: 1, maxLength: 120, description: "The email address the visitor gave for the confirmation." },
        },
      },
      execute: book,
    };
  }
}
