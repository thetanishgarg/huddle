// Registers Huddle's operations with the agent runtime. agent-manifest.json loads this
// module through "actions.module". Only names in "actions.agentTools" become model
// tools, called website_<name>. Every rule lives in js/arbiter.js; the page object in
// js/huddle-page.js keeps the vault, the rounds and the deal.
import { App } from "./js/huddle-page.js";

/**
 * The page's actions: read the huddle, plan a round, settle offers, lock the deal.
 */
class HuddleActions {
  /**
   * Register every action.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(HuddleActions.readState());
    actions.register(HuddleActions.planRound());
    actions.register(HuddleActions.settleTrip());
    actions.register(HuddleActions.lockTrip());
  }

  /**
   * The read of the huddle's public state.
   *
   * :return: The action definition.
   */
  static readState() {
    return {
      name: "get_huddle_state",
      description: "Read the huddle: today's date and the coming weekend's dates, the friends' names (their private briefs are sealed and never shown), the seller sites and their tools, the current round with its offers and the arbiter's verdict, and the locked deal if any. Changes nothing. Call it when you need dates or where things stand.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  /**
   * Start a negotiation round on some dates.
   *
   * :return: The action definition.
   */
  static planRound() {
    return {
      name: "plan_round",
      description: "Start a round of offers for a trip. The arbiter checks the dates against every friend's sealed dates, works out the rooms and vehicles from their sealed must-haves, and returns requests: the exact request text for each seller tool. Call it when the visitor names dates or agrees to the arbiter's suggested dates. Then, in one reply, call every tool in requests with its request text unchanged. Returns ok false with a reason and a suggestion when the dates do not fit someone. Shows the round on the page's board.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["start_date", "nights"],
        properties: {
          start_date: { type: "string", minLength: 10, maxLength: 15, description: "First day of the trip as YYYY-MM-DD, or coming_friday, or coming_saturday." },
          nights: { type: "integer", minimum: 1, maximum: 5, description: "Nights on the island, such as 2 for Friday to Sunday." },
        },
      },
      execute: (args) => App.page.planRound(args),
    };
  }

  /**
   * Give the arbiter the sellers' offer codes for the current round.
   *
   * :return: The action definition.
   */
  static settleTrip() {
    return {
      name: "settle_trip",
      description: "Give the arbiter the HUD1 offer codes the sellers returned in this round, copied exactly. The arbiter reads the terms and totals from the codes themselves, checks every friend's sealed budget and dates, and returns status: deal_ready (with each friend's share), over_budget (with bids and the requests to send them), unavailable (a seller can't supply these dates, with other dates that fit everyone), waiting or no_deal. Only says whether each friend fits, never their budget. Shows the verdict on the page's board.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offer_codes"],
        properties: {
          offer_codes: {
            type: "array",
            minItems: 1,
            maxItems: 6,
            items: { type: "string", minLength: 20, maxLength: 120 },
            description: "Every HUD1-... offer code the sellers returned in this round, each copied exactly.",
          },
        },
      },
      execute: (args) => App.page.settle(args),
    };
  }

  /**
   * Lock the deal the arbiter found.
   *
   * :return: The action definition.
   */
  static lockTrip() {
    return {
      name: "lock_trip",
      description: "Lock the deal after the arbiter said deal_ready and the group agreed. The browser shows each friend their share and every friend must approve before it runs. It books nothing: it returns requests, the exact booking request for each seller tool, to send when the group asks to book. Returns ok false with the reason when no deal is ready.",
      effect: "irreversible",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.lockTrip(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = HuddleActions.registerActions;
