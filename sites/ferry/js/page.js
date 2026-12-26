// Lantern Ferry Co.'s page script. It creates the one page object, App.page, which the
// page's own forms and the assistant's actions (site-actions.js) both use.
import { SellerPage } from "./shared/seller-page.js";
import { FerryRules } from "./ferry-rules.js";
import { Dates } from "./shared/dates.js";

/**
 * The page's renderers, given to the shared seller page.
 */
class FerryPage {
  /**
   * Render the timetable for the next two weeks.
   *
   * :param facts: FerryRules.facts().
   * :param container: The #facts element.
   * :param el: The element helper.
   */
  static renderFacts(facts, container, el) {
    const scroll = el("div", "", "table-scroll panel");
    const table = el("table");
    const head = el("tr");
    for (const title of ["Day", "Fare", "To island 08:30", "To island 17:30", "Back 10:00", "Back 16:00"]) {
      head.append(el("th", title, "", { scope: "col" }));
    }
    table.append(el("thead"), el("tbody"));
    table.tHead.append(head);
    const seats = (count) => {
      const cell = el("td");
      cell.append(el("span", count >= 12 ? `${count} seats` : `${count} left`, count >= 12 ? "badge good" : count > 0 ? "badge warn" : "badge bad"));
      return cell;
    };
    for (const row of facts.nextTwoWeeks) {
      const line = el("tr");
      line.append(el("th", row.label, "", { scope: "row" }), el("td", row.fare));
      for (const sailing of [...row.toIsland, ...row.toMainland]) {
        line.append(seats(sailing.seatsLeft));
      }
      table.tBodies[0].append(line);
    }
    scroll.append(table);
    const notes = el("ul", "", "muted small");
    for (const term of facts.terms) {
      notes.append(el("li", term));
    }
    container.append(scroll, notes);
  }

  /**
   * Fill the offer form with the coming weekend.
   *
   * :param form: The offer form.
   */
  static prefill(form) {
    const saturday = Dates.addDays(Dates.comingFriday(), 1);
    form.elements.out_date.value = saturday;
    form.elements.back_date.value = Dates.addDays(saturday, 2);
    form.elements.passengers.value = "2";
    form.elements.back_time.value = "16:00";
  }
}

export const App = {
  page: new SellerPage(FerryRules, {
    renderFacts: FerryPage.renderFacts,
    prefill: FerryPage.prefill,
    bookLabel: "Book these tickets",
  }),
};

if (typeof window !== "undefined") {
  App.page.start();
}
