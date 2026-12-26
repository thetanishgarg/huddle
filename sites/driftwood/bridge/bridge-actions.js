// What Driftwood Stays shares with other agent sites, through its action bridge.
// When another site's assistant calls this site's network, the bridge loads this module
// in a hidden frame on this site's origin. The reads return only public facts (the
// rooms, prices and free rooms the page shows), so every site may use them. The booking
// opens a window on this site, and only the sites in BOOKERS may ask for it.
import { StayRules } from "../js/stay-rules.js";
import { Ledger } from "../js/shared/ledger.js";
import { SellerActions } from "../js/shared/seller-actions.js";
import { BookingWindow } from "../js/shared/booking-window.js";

/** Sites allowed to ask for a booking, as exact origins. Never "*". */
const BOOKERS = @@HUDDLE_ORIGIN_LIST@@;

/** Every site on the web, for the public reads. */
const EVERY_SITE = ["*"];

/**
 * Register the shared reads and the shared booking.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  const shared = { availability: "bridge", callerOrigins: EVERY_SITE };
  const ledger = () => new Ledger(StayRules.ID);
  const page = new URL("../", import.meta.url).href;
  actions.register(SellerActions.facts(StayRules, () => ({ ...StayRules.facts(ledger()), links: { thisSite: page, getAnOffer: `${page}#offer` } }), shared));
  actions.register(SellerActions.quote(StayRules, ledger, shared));
  actions.register(SellerActions.answerBid(StayRules, ledger, shared));
  actions.register(BookingWindow.definition(StayRules, BOOKERS, { heading: "Confirm your stay at Driftwood", confirmLabel: "Book this stay" }));
}
