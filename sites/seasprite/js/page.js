// Sea Sprite Scooters' page script. It creates the one page object, App.page, which the
// page's own forms and the assistant's actions (site-actions.js) both use.
import { SellerPage } from "./shared/seller-page.js";
import { FleetRules } from "./fleet-rules.js";
import { Dates } from "./shared/dates.js";

/**
 * The page's renderers, given to the shared seller page.
 */
class FleetPage {
  /**
   * Render the vehicle cards.
   *
   * :param facts: FleetRules.facts().
   * :param container: The #facts element.
   * :param el: The element helper.
   */
  static renderFacts(facts, container, el) {
    const cards = el("div", "", "cards");
    for (const vehicle of facts.vehicles) {
      const card = el("article", "", "card");
      card.append(
        el("div", vehicle.id === "ebike" ? "🚲" : "🛵", vehicle.id === "ebike" ? "ride-art e" : "ride-art", { "aria-hidden": "true" }),
        el("h3", vehicle.name),
        el("p", vehicle.about, "muted"),
        el("p", `${vehicle.perDay} a day`, "price"),
        el("p", `${vehicle.riders === 2 ? "Rider and passenger" : "One rider"} · ${vehicle.inFleet} in the fleet`, "small muted"),
      );
      cards.append(card);
    }
    const notes = el("ul", "", "muted small");
    for (const term of [facts.bids, ...facts.terms]) {
      notes.append(el("li", term));
    }
    container.append(cards, notes);
  }

  /**
   * Fill the offer form with the coming weekend.
   *
   * :param form: The offer form.
   */
  static prefill(form) {
    form.elements.start.value = Dates.addDays(Dates.comingFriday(), 1);
    form.elements.days.value = "2";
    form.elements.twin_scooter.value = "1";
  }
}

export const App = {
  page: new SellerPage(FleetRules, {
    renderFacts: FleetPage.renderFacts,
    prefill: FleetPage.prefill,
    bookLabel: "Book this rental",
  }),
};

if (typeof window !== "undefined") {
  App.page.start();
}
