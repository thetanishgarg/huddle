// Driftwood Stays' page script. It creates the one page object, App.page, which the
// page's own forms and the assistant's actions (site-actions.js) both use.
import { SellerPage } from "./shared/seller-page.js";
import { StayRules } from "./stay-rules.js";
import { Dates } from "./shared/dates.js";

/**
 * The page's renderers, given to the shared seller page.
 */
class StayPage {
  /** A picture for each room, drawn with an emoji on a colour. */
  static ART = { sea_view_twin: ["sv", "🌊"], garden_twin: ["gt", "🌿"], bunk_room: ["bk", "🛏️"] };

  /**
   * Render the room cards.
   *
   * :param facts: StayRules.facts().
   * :param container: The #facts element.
   * :param el: The element helper.
   */
  static renderFacts(facts, container, el) {
    const cards = el("div", "", "cards");
    for (const room of facts.rooms) {
      const card = el("article", "", "card");
      const [kind, emoji] = StayPage.ART[room.id];
      card.append(
        el("div", emoji, `room-art ${kind}`, { "aria-hidden": "true" }),
        el("h3", room.name),
        el("p", room.about, "muted"),
        el("p", `${room.perNight} a night`, "price"),
        el("p", `${room.fridayOrSaturdayNight} on Friday and Saturday nights · sleeps ${room.sleeps} · ${room.roomsInHouse} in the house`, "small muted"),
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
    form.elements.checkin.value = Dates.addDays(Dates.comingFriday(), 1);
    form.elements.nights.value = "2";
    form.elements.garden_twin.value = "1";
  }
}

export const App = {
  page: new SellerPage(StayRules, {
    renderFacts: StayPage.renderFacts,
    prefill: StayPage.prefill,
    bookLabel: "Book this stay",
  }),
};

if (typeof window !== "undefined") {
  App.page.start();
}
