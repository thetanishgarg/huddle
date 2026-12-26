// Shared test setup: pin today's date and load the built sites' modules from dist/local.
// Run `node scripts/build.mjs --target local` first (npm test does).
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** A Monday, so the coming Friday is 2027-01-15 and the demo story is fixed. */
export const TODAY = "2027-01-11";
globalThis.HUDDLE_TODAY = TODAY;

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIST = path.join(ROOT, "dist", "local");

/**
 * Import a module from a built site.
 *
 * :param site: The site folder, such as "huddle".
 * :param file: The file inside it.
 * :return: The module.
 */
export function load(site, file) {
  return import(pathToFileURL(path.join(DIST, site, file)).href);
}

export const { Dates } = await load("huddle", "js/shared/dates.js");
export const { OfferCode } = await load("huddle", "js/shared/offer-code.js");
export const { Ledger } = await load("huddle", "js/shared/ledger.js");
export const { Arbiter } = await load("huddle", "js/arbiter.js");
export const { FerryRules } = await load("ferry", "js/ferry-rules.js");
export const { StayRules } = await load("driftwood", "js/stay-rules.js");
export const { FleetRules } = await load("seasprite", "js/fleet-rules.js");

/**
 * The demo's sample group, from Huddle's own page object.
 *
 * :return: The briefs.
 */
export async function sampleGroup() {
  const { HuddlePage } = await load("huddle", "js/huddle-page.js");
  return HuddlePage.sampleGroup(TODAY);
}

/**
 * Ask each seller for a round's offers with its own rules, as its quote tool would.
 *
 * :param plan: A plan from Arbiter.planRound.
 * :param ledgers: {ferry, stay, wheels} ledgers.
 * :return: The quote results by kind.
 */
export function quoteAll(plan, ledgers) {
  const trip = plan.trip;
  return {
    ferry: FerryRules.quote({ outDate: trip.start, outTime: "08:30", backDate: trip.end, backTime: "16:00", passengers: trip.people }, ledgers.ferry),
    stay: StayRules.quote({ checkin: trip.start, nights: trip.nights, rooms: plan.list.rooms }, ledgers.stay),
    wheels: FleetRules.quote({ start: trip.start, days: trip.nights, vehicles: plan.list.vehicles }, ledgers.wheels),
  };
}

/**
 * Fresh in-memory ledgers for the three sellers.
 *
 * :return: {ferry, stay, wheels}.
 */
export function ledgers() {
  return { ferry: new Ledger("FERRY", null), stay: new Ledger("DRIFT", null), wheels: new Ledger("SPRITE", null) };
}
