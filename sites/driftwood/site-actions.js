// Registers Driftwood Stays's operations with the agent runtime. agent-manifest.json
// loads this module through "actions.module". Only names in "actions.agentTools" become
// model tools, called website_<name>. Every rule lives in js/stay-rules.js.
import { App } from "./js/page.js";
import { StayRules } from "./js/stay-rules.js";
import { SellerActions } from "./js/shared/seller-actions.js";

/**
 * Register the page's actions: the facts, a quote, a bid, and a booking that the
 * visitor confirms.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  actions.register(SellerActions.facts(StayRules, () => App.page.getState()));
  actions.register(SellerActions.quote(StayRules, () => App.page.ledger));
  actions.register(SellerActions.answerBid(StayRules, () => App.page.ledger));
  actions.register(SellerActions.bookOffer(StayRules, (args) => App.page.bookOffer(args)));
}
