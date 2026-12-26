// Registers Lantern Ferry Co.'s operations with the agent runtime. agent-manifest.json
// loads this module through "actions.module". Only names in "actions.agentTools" become
// model tools, called website_<name>. Every rule lives in js/ferry-rules.js.
import { App } from "./js/page.js";
import { FerryRules } from "./js/ferry-rules.js";
import { SellerActions } from "./js/shared/seller-actions.js";

/**
 * Register the page's actions: the facts, a quote, a bid, and a booking that the
 * visitor confirms.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  actions.register(SellerActions.facts(FerryRules, () => App.page.getState()));
  actions.register(SellerActions.quote(FerryRules, () => App.page.ledger));
  actions.register(SellerActions.answerBid(FerryRules, () => App.page.ledger));
  actions.register(SellerActions.bookOffer(FerryRules, (args) => App.page.bookOffer(args)));
}
