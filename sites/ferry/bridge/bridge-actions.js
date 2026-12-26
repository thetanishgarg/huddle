// What Lantern Ferry Co. shares with other agent sites, through its action bridge.
// When another site's assistant calls this site's network, the bridge loads this module
// in a hidden frame on this site's origin. The reads return only public facts (the
// timetable, fares and seats the page shows), so every site may use them. The booking
// opens a window on this site, and only the sites in BOOKERS may ask for it.
import { FerryRules } from "../js/ferry-rules.js";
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
  const ledger = () => new Ledger(FerryRules.ID);
  const page = new URL("../", import.meta.url).href;
  actions.register(SellerActions.facts(FerryRules, () => ({ ...FerryRules.facts(ledger()), links: { thisSite: page, getAnOffer: `${page}#offer` } }), shared));
  actions.register(SellerActions.quote(FerryRules, ledger, shared));
  actions.register(SellerActions.answerBid(FerryRules, ledger, shared));
  actions.register(BookingWindow.definition(FerryRules, BOOKERS, { heading: "Confirm your ferry tickets", confirmLabel: "Book these tickets" }));
}
