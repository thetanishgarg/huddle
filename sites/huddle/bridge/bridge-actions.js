// What Huddle shares with other agent sites, through its action bridge.
//
// Any agentic site can hand Huddle a group decision. Its agent calls Huddle's network
// and passes each member's private brief as private context (sly_data field
// "group_briefs"), which no AI model sees. Huddle's arbiter runs here, in a hidden frame
// on Huddle's origin, reads the briefs from that private context, and answers with the
// same rules as on Huddle's own page. The caller's visitor talks to the sellers through
// the caller's own partner calls; this bridge plans rounds and settles offer codes.
import { Arbiter } from "../js/arbiter.js";
import { Dates } from "../js/shared/dates.js";
import { OfferCode } from "../js/shared/offer-code.js";

/** Every site on the web: these reads use only what the caller sends. */
const EVERY_SITE = ["*"];

/** The sly_data field a caller puts the briefs in. */
const BRIEFS = "group_briefs";

/**
 * Read the briefs from the caller's private context.
 *
 * :param context: The bridge's call details, with slyData.
 * :return: {briefs} or {ok: false, reason}.
 */
function briefsOf(context) {
  const briefs = context?.slyData?.[BRIEFS];
  const problem = Arbiter.briefsProblem(briefs);
  if (problem) {
    return { ok: false, reason: `Huddle needs every member's brief as private context: the calling site's agent passes sly_data field "${BRIEFS}", a list of {id, name, earliest, latest, budget, needs}, with allow.to_downstream.sly_data ["${BRIEFS}"]. ${problem}` };
  }
  return { briefs: briefs };
}

/**
 * Register the shared reads.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  const shared = { availability: "bridge", callerOrigins: EVERY_SITE, slyData: { reads: [BRIEFS] } };
  actions.register({
    name: "get_huddle_state",
    description: "Read how Huddle works for a calling site: today's date, the coming weekend, the seller kinds it plans for, and the private context it needs. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: (args, context) => {
      const friday = Dates.comingFriday();
      return {
        today: Dates.today(),
        comingFriday: friday,
        sellerKinds: Arbiter.KINDS,
        needs: Arbiter.NEEDS,
        privateContext: `Pass the group's briefs as sly_data field "${BRIEFS}". ${context?.slyData?.[BRIEFS] ? "Received." : "Not received yet."}`,
      };
    },
    ...shared,
  });
  actions.register({
    name: "plan_round",
    description: "Plan a round for the caller's group: checks the dates against each member's private brief and returns the request text for each kind of seller (ferry, stay, wheels). Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["start_date", "nights"],
      properties: {
        start_date: { type: "string", minLength: 10, maxLength: 15, description: "First day of the trip as YYYY-MM-DD, or coming_friday, or coming_saturday." },
        nights: { type: "integer", minimum: 1, maximum: 5, description: "Nights on the island." },
      },
    },
    execute: (args, context) => {
      const read = briefsOf(context);
      return read.briefs ? Arbiter.planRound(read.briefs, { start: args.start_date, nights: args.nights }) : read;
    },
    ...shared,
  });
  actions.register({
    name: "settle_trip",
    description: "Settle a round for the caller's group from every HUD1 offer code, one per seller: the arbiter reads the trip from the codes, checks each member's private brief and returns the verdict, with bids when it is over budget. Changes nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["offer_codes"],
      properties: {
        offer_codes: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", minLength: 20, maxLength: 120 }, description: "Every HUD1 offer code, one per seller, copied exactly." },
      },
    },
    execute: (args, context) => {
      const read = briefsOf(context);
      if (!read.briefs) {
        return read;
      }
      const ferry = args.offer_codes.map((code) => OfferCode.decode(code)).find((offer) => offer.ok && offer.kind === "ferry");
      if (!ferry) {
        return { ok: false, reason: "Include the Lantern Ferry offer code: Huddle reads the trip's dates from it." };
      }
      const trip = { start: ferry.terms.outDate, nights: Dates.daysBetween(ferry.terms.outDate, ferry.terms.backDate) };
      const plan = Arbiter.planRound(read.briefs, trip);
      if (!plan.ok) {
        return plan;
      }
      const offers = Arbiter.readOffers(args.offer_codes, plan.trip, plan.list);
      return { ok: true, ...Arbiter.settle(read.briefs, { trip: plan.trip, list: plan.list, offers: offers.offers }), problems: offers.problems };
    },
    ...shared,
  });
}
