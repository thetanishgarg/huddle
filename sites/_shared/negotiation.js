// How a seller answers a bid, in plain deterministic code. No AI model decides a price.
// Each seller passes its own list price and its own lowest acceptable total (its floor).
// The floor never leaves the seller's code: replies say only whether a bid is accepted
// and, if not, what the seller offers instead.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * Answers a bid against a list price and a floor.
 */
export class Negotiation {
  /**
   * Round a total up to the next 10 rupees.
   *
   * :param amount: The amount.
   * :return: The rounded amount.
   */
  static roundUp10(amount) {
    return Math.ceil(amount / 10) * 10;
  }

  /**
   * Decide on a bid.
   *
   * :param listTotal: The list price for the whole offer.
   * :param floor: The seller's lowest acceptable total. Equal to listTotal when the
   *   seller does not negotiate.
   * :param bid: The buyer's bid for the whole offer, or null for a plain quote.
   * :return: {status, total, note}: "Q" at the list price, "A" at the bid, or "C" with a
   *   counter-offer between the bid and the list price.
   */
  static decide(listTotal, floor, bid) {
    if (bid === null || bid === undefined) {
      return { status: "Q", total: listTotal, note: "List price." };
    }
    if (bid >= listTotal) {
      return { status: "Q", total: listTotal, note: "The bid is at or above the list price, so the list price stands." };
    }
    if (bid >= floor) {
      return { status: "A", total: bid, note: "Bid accepted." };
    }
    const counter = Math.min(listTotal, Math.max(floor, Negotiation.roundUp10((bid + listTotal) / 2)));
    if (counter >= listTotal) {
      return { status: "Q", total: listTotal, note: "This seller does not discount this offer, so the list price stands." };
    }
    return { status: "C", total: counter, note: "Bid too low. This is the seller's counter-offer." };
  }
}
