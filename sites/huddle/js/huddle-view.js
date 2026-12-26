// Draws Huddle's page: the group, the negotiation board, the deal and the sellers.
// It reads App.page and calls its methods; it holds no rules of its own.
import { App, SELLERS } from "./huddle-page.js";
import { Arbiter } from "./arbiter.js";
import { Dates } from "./shared/dates.js";

/**
 * The page's view.
 */
class HuddleView {
  /**
   * Make an element with text, a class and attributes.
   *
   * :param tag: The tag name.
   * :param text: The text, or "".
   * :param className: The class, or "".
   * :param attributes: Attributes to set.
   * :return: The element.
   */
  static el(tag, text = "", className = "", attributes = {}) {
    const element = document.createElement(tag);
    if (text) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    return element;
  }

  /**
   * Write rupees the Indian way, such as ₹23,930.
   *
   * :param amount: Whole rupees.
   * :return: The text.
   */
  static rupees(amount) {
    return `₹${Number(amount).toLocaleString("en-IN")}`;
  }

  /**
   * Draw everything.
   *
   * :param page: App.page.
   */
  render(page) {
    this.renderGroup(page);
    this.renderBoard(page);
  }

  /**
   * Draw the friends' cards: names and sealed locks only.
   *
   * :param page: App.page.
   */
  renderGroup(page) {
    const list = document.querySelector("#friends");
    list.replaceChildren();
    for (const brief of page.vault) {
      const card = HuddleView.el("li", "", "friend");
      const avatar = HuddleView.el("span", brief.name.trim().charAt(0).toUpperCase(), "avatar", { "aria-hidden": "true" });
      const name = HuddleView.el("span", brief.name, "friend-name");
      const sealed = HuddleView.el("span", "🔒 Brief sealed", "badge good");
      const edit = HuddleView.el("button", "Open my brief", "secondary small-button", { type: "button", "aria-label": `Open ${brief.name}'s private brief` });
      edit.addEventListener("click", () => this.openBrief(page, brief.id));
      card.append(avatar, name, sealed, edit);
      list.append(card);
    }
    document.querySelector("#group-size").textContent = `${page.vault.length} friends`;
  }

  /**
   * Open one friend's private brief in a dialog, to read or change it. Saving it clears
   * the board, since the deal must be settled again.
   *
   * :param page: App.page.
   * :param id: The friend's id, or null to add a friend.
   */
  openBrief(page, id) {
    const friday = Dates.comingFriday();
    const brief = page.vault.find((each) => each.id === id) || { id: `friend-${Date.now()}`, name: "", earliest: friday, latest: Dates.addDays(friday, 3), budget: 6000, needs: [] };
    const dialog = HuddleView.el("dialog", "", "brief-dialog", { "aria-labelledby": "brief-title" });
    const form = HuddleView.el("form", "", "", { method: "dialog" });
    form.append(
      HuddleView.el("h2", id ? `${brief.name}'s private brief` : "Add a friend", "", { id: "brief-title" }),
      HuddleView.el("p", "Only the arbiter reads this. The assistant and the sellers never see it. In a real huddle each friend fills this in on their own phone.", "muted small"),
    );
    const field = (label, input) => {
      const wrap = HuddleView.el("div", "", "field");
      const id = `brief-${input.name}`;
      input.id = id;
      wrap.append(HuddleView.el("label", label, "", { for: id }), input);
      return wrap;
    };
    const name = HuddleView.el("input", "", "", { name: "name", maxlength: "30", required: "" });
    name.value = brief.name;
    const earliest = HuddleView.el("input", "", "", { name: "earliest", type: "date" });
    earliest.value = brief.earliest;
    const latest = HuddleView.el("input", "", "", { name: "latest", type: "date" });
    latest.value = brief.latest;
    const budget = HuddleView.el("input", "", "", { name: "budget", type: "number", min: "0", step: "100" });
    budget.value = String(brief.budget);
    const needs = HuddleView.el("fieldset");
    needs.append(HuddleView.el("legend", "Must-haves"));
    for (const [need, label] of Object.entries(Arbiter.NEEDS)) {
      const row = HuddleView.el("label", "", "check");
      const box = HuddleView.el("input", "", "", { type: "checkbox", name: "needs", value: need });
      box.checked = brief.needs.includes(need);
      row.append(box, document.createTextNode(` ${label}`));
      needs.append(row);
    }
    const error = HuddleView.el("p", "", "field-error", { role: "alert" });
    error.hidden = true;
    const save = HuddleView.el("button", "Seal this brief", "", { type: "submit", value: "save" });
    const cancel = HuddleView.el("button", "Close", "secondary", { type: "button" });
    cancel.addEventListener("click", () => dialog.close());
    const remove = HuddleView.el("button", "Remove from the group", "secondary", { type: "button" });
    remove.hidden = !id || page.vault.length <= 2;
    remove.addEventListener("click", () => {
      page.setBriefs(page.vault.filter((each) => each.id !== brief.id));
      dialog.close();
    });
    const grid = HuddleView.el("div", "", "form-grid");
    grid.append(field("Name", name), field("Budget for the whole trip (₹)", budget), field("Free from", earliest), field("Back by", latest));
    const actions = HuddleView.el("div", "", "actions");
    actions.append(save, cancel, remove);
    form.append(grid, needs, error, actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const updated = {
        id: brief.id,
        name: name.value.trim(),
        earliest: earliest.value,
        latest: latest.value,
        budget: Number.parseInt(budget.value, 10),
        needs: [...form.querySelectorAll('input[name="needs"]:checked')].map((box) => box.value),
      };
      const briefs = id ? page.vault.map((each) => (each.id === id ? updated : each)) : [...page.vault, updated];
      const done = page.setBriefs(briefs);
      error.hidden = done.ok;
      error.textContent = done.ok ? "" : done.reason;
      if (done.ok) {
        dialog.close();
      }
    });
    dialog.append(form);
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Draw the negotiation board: one card per round, then the deal.
   *
   * :param page: App.page.
   */
  renderBoard(page) {
    const board = document.querySelector("#board");
    board.replaceChildren();
    if (!page.rounds.length) {
      board.append(HuddleView.el("p", "No offers yet. Ask Huddle to plan a weekend, and each round of offers appears here as the sellers answer.", "empty"));
    }
    page.rounds.forEach((round, index) => board.append(this.roundCard(round, index + 1)));
    const deal = this.dealCard(page);
    if (deal) {
      board.append(deal);
    }
    document.querySelector("#round-count").textContent = page.rounds.length ? `${page.rounds.length} round${page.rounds.length === 1 ? "" : "s"}` : "Not started";
  }

  /**
   * Draw one round.
   *
   * :param round: The round.
   * :param number: Its number.
   * :return: The card.
   */
  roundCard(round, number) {
    const card = HuddleView.el("article", "", "round");
    const verdict = round.verdict;
    card.classList.add(`round-${verdict ? verdict.status : "open"}`);
    const head = HuddleView.el("div", "", "round-head");
    head.append(
      HuddleView.el("h3", `Round ${number} · ${Dates.short(round.trip.start)} → ${Dates.short(round.trip.end)}`),
      HuddleView.el("span", `${round.trip.nights} night${round.trip.nights === 1 ? "" : "s"} · ${round.trip.people} people`, "muted small"),
    );
    card.append(head, HuddleView.el("p", `Asked for: ${round.listText}`, "muted small"));
    const rows = HuddleView.el("ul", "", "offers");
    for (const kind of Arbiter.KINDS) {
      if (!round.requests[kind]) {
        continue;
      }
      const offer = round.offers[kind];
      const row = HuddleView.el("li", "", "offer");
      row.append(HuddleView.el("span", SELLERS[kind].emoji, "offer-emoji", { "aria-hidden": "true" }), HuddleView.el("span", SELLERS[kind].name, "offer-seller"));
      if (!offer) {
        row.append(HuddleView.el("span", "Waiting for an offer", "badge"));
      } else {
        const tone = { Q: "", A: "good", C: "warn", X: "bad" }[offer.status];
        row.append(
          HuddleView.el("span", { Q: "List price", A: "Bid accepted", C: "Counter-offer", X: "Can't supply" }[offer.status], `badge ${tone}`),
          HuddleView.el("span", offer.status === "X" ? "—" : `${HuddleView.rupees(offer.total)}${round.was?.[kind] ? ` (was ${HuddleView.rupees(round.was[kind])})` : ""}`, "offer-total"),
          HuddleView.el("code", offer.code, "offer-code", { title: "HUD1 offer code: every term and the total" }),
        );
      }
      rows.append(row);
    }
    card.append(rows);
    if (verdict) {
      const banner = HuddleView.el("div", "", "verdict");
      banner.append(HuddleView.el("p", verdict.summary, "verdict-summary"));
      if (verdict.suggestion) {
        banner.append(HuddleView.el("p", verdict.suggestion, "small"));
      }
      if (verdict.bids) {
        banner.append(HuddleView.el("p", `Huddle bids: ${verdict.bids.map((bid) => `${bid.seller} ${HuddleView.rupees(bid.bid)} (was ${HuddleView.rupees(bid.from)})`).join(" · ")}`, "small"));
      }
      if (verdict.fits) {
        const chips = HuddleView.el("ul", "", "fit-chips", { "aria-label": "Who this fits" });
        for (const friend of verdict.fits) {
          chips.append(HuddleView.el("li", `${friend.fits ? "✓" : "✕"} ${friend.name}`, friend.fits ? "fit" : "nofit"));
        }
        banner.append(chips);
      }
      card.append(banner);
    }
    return card;
  }

  /**
   * Draw the deal: ready to lock, or locked with its bookings.
   *
   * :param page: App.page.
   * :return: The card, or null when there is no deal yet.
   */
  dealCard(page) {
    const ready = page.checkLock();
    if (!page.deal && !ready.ok) {
      return null;
    }
    const card = HuddleView.el("article", "", "deal");
    if (page.deal) {
      card.classList.add("locked");
      card.append(
        HuddleView.el("p", "Deal locked", "eyebrow"),
        HuddleView.el("h3", `${page.deal.reference} · ${HuddleView.rupees(page.deal.total)} · ${Dates.short(page.deal.trip.start)} → ${Dates.short(page.deal.trip.end)}`),
      );
    } else {
      card.append(
        HuddleView.el("p", "Deal ready", "eyebrow"),
        HuddleView.el("h3", `${HuddleView.rupees(ready.verdict.total)} for ${page.vault.length} friends, and it fits everyone`),
      );
    }
    const shares = HuddleView.el("ul", "", "shares");
    for (const share of (page.deal || ready.verdict).shares) {
      shares.append(HuddleView.el("li", `${share.name} pays ${HuddleView.rupees(share.share)}`));
    }
    card.append(shares);
    if (page.deal) {
      const list = HuddleView.el("ol", "", "bookings");
      for (const code of page.deal.codes) {
        const kind = Arbiter.KINDS.find((each) => code.includes(`-${Arbiter.SELLER_OF_KIND[each]}-`));
        const item = HuddleView.el("li");
        const link = HuddleView.el("a", `Book on ${SELLERS[kind].name}'s site`, "", { href: `${SELLERS[kind].site}?offer=${encodeURIComponent(code)}#offer`, target: "_blank", rel: "noopener" });
        item.append(link, document.createTextNode(" or ask Huddle to book it for you."));
        list.append(item);
      }
      card.append(HuddleView.el("p", "Each seller books on its own site, in its own window, where you type your details. Huddle only passes on the offer code.", "small"), list);
    } else {
      const lock = HuddleView.el("button", "Lock the deal", "", { type: "button", id: "lock-deal" });
      lock.addEventListener("click", () => document.dispatchEvent(new CustomEvent("huddle:lock")));
      card.append(lock, HuddleView.el("p", "Each friend approves their own share before anything is locked. Nothing is booked yet.", "small muted"));
    }
    return card;
  }

  /**
   * Draw the seller cards, with each site's conformance result when the build has one.
   */
  async renderSellers() {
    const list = document.querySelector("#sellers");
    let trust = {};
    try {
      const response = await fetch(new URL("../trust.json", import.meta.url));
      trust = response.ok ? await response.json() : {};
    } catch {
      trust = {};
    }
    this.trust = trust;
    for (const kind of Arbiter.KINDS) {
      const seller = SELLERS[kind];
      const card = HuddleView.el("article", "", "card seller");
      const check = trust.sites?.[kind];
      card.append(
        HuddleView.el("div", seller.emoji, "seller-emoji", { "aria-hidden": "true" }),
        HuddleView.el("h3", seller.name),
        HuddleView.el("p", seller.what, "muted"),
        HuddleView.el("p", check ? `${check.result === "PASS" ? "✓ Passes" : "✕ Fails"} the agentic-web conformance check (${check.checked})` : "Conformance check: not run for this build", check?.result === "PASS" ? "badge good" : "badge"),
      );
      const links = HuddleView.el("p", "", "small");
      links.append(HuddleView.el("a", "Visit the site", "", { href: seller.site, target: "_blank", rel: "noopener" }), document.createTextNode(" · "), HuddleView.el("a", "Network file", "", { href: `${seller.network}.network.json`, target: "_blank", rel: "noopener" }));
      card.append(links, HuddleView.el("code", seller.network, "code-line"));
      list.append(card);
    }
  }
}

const view = new HuddleView();
if (typeof document !== "undefined") {
  App.page.view = view;
  view.render(App.page);
  view.renderSellers();
  document.querySelector("#add-friend")?.addEventListener("click", () => view.openBrief(App.page, null));
  document.querySelector("#reset-group")?.addEventListener("click", () => {
    App.page.setBriefs(App.page.constructor.sampleGroup());
  });
  document.querySelector("#reset-board")?.addEventListener("click", () => {
    App.page.resetRounds();
    App.page.render();
  });
}
export { view };
