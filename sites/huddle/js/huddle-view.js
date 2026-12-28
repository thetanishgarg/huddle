// Draws Huddle's page: the group and its invites, the live wire between Huddle and the
// sellers, the negotiation board, the deal receipt, the privacy ledger and the sellers.
// It reads App.page and calls its methods; it holds no rules of its own.
import { App, SELLERS } from "./huddle-page.js";
import { Arbiter } from "./arbiter.js";
import { Dates } from "./shared/dates.js";

/** Plain words and a tone for each offer status. */
const STATUS = {
  Q: { words: "List price", tone: "" },
  A: { words: "Bid accepted", tone: "good" },
  C: { words: "Counter-offer", tone: "warn" },
  X: { words: "Can't supply", tone: "bad" },
};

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
   * Make an SVG element with attributes.
   *
   * :param tag: The tag name.
   * :param attributes: Attributes to set.
   * :param text: Text content, or "".
   * :return: The element.
   */
  static svg(tag, attributes = {}, text = "") {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    if (text) {
      element.textContent = text;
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
   * Shorten a text to a length, with an ellipsis.
   *
   * :param text: The text.
   * :param length: The longest result.
   * :return: The text.
   */
  static clip(text, length) {
    const plain = String(text || "");
    return plain.length > length ? `${plain.slice(0, length - 1)}…` : plain;
  }

  /**
   * Draw everything that depends on the group and the rounds.
   *
   * :param page: App.page.
   */
  render(page) {
    this.renderGroup(page);
    this.renderWire(page);
    this.renderBoard(page);
    this.renderNext(page);
  }

  /**
   * Record the agent's state, from site.js once the runtime has started.
   *
   * :param state: {ready, needsKey, failed}.
   */
  setAssistant(state) {
    this.assistant = { ...this.assistant, ...state };
    this.renderNext(App.page);
  }

  /**
   * The one next step the visitor can take, worked out from the agent and the board.
   *
   * :param page: App.page.
   * :return: {step, eyebrow, title, body, prompt, button, form}.
   */
  nextStep(page) {
    const assistant = this.assistant || {};
    const round = page.current();
    const verdict = round?.verdict;
    if (assistant.failed) {
      return { step: "connect", title: "The agent couldn't load", body: "Reload the page to try again. The group and the board still work without it." };
    }
    if (!assistant.ready) {
      return { step: "connect", title: "Starting Huddle's agent…", body: "This takes a second." };
    }
    if (assistant.needsKey) {
      return { step: "connect", title: "Connect an AI model", body: "Paste an API key from any provider below. Groq and Google AI Studio give free keys in about a minute. The key stays in this browser and goes only to that provider.", form: true };
    }
    if (page.deal) {
      return { step: "book", title: "Book with each seller", body: `Deal ${page.deal.reference} is locked. Each seller opens its own window, where you type your name and email. Nothing is charged.`, prompt: "Book everything for us.", button: "Book everything" };
    }
    if (page.checkLock().ok) {
      return { step: "lock", title: "Everyone approves the deal", body: `${HuddleView.rupees(verdict.total)} fits all ${page.vault.length} friends. Each friend ticks their own share before anything is locked.`, prompt: "Lock the deal.", button: "Lock the deal" };
    }
    if (page.mode === "own" && page.vault.length < 2) {
      return { step: "plan", title: "Waiting for your friends' briefs", body: "Send the invite link in your group chat. Each sealed brief shows up in the group as a lock." };
    }
    if (verdict?.status === "over_budget") {
      return { step: "negotiate", title: "Send the bids", body: `These offers are over one friend's budget. The rules worked out fair bids: ${verdict.bids.map((bid) => `${bid.seller} ${HuddleView.rupees(bid.bid)}`).join(", ")}. Each seller answers by its own rules.`, prompt: "Go ahead and send the bids.", button: "Send the bids" };
    }
    if (verdict?.status === "waiting" || (round && !verdict)) {
      return { step: "negotiate", title: "Waiting for the sellers", body: "Some sellers haven't answered yet.", prompt: "Ask the sellers that haven't answered again, then settle.", button: "Ask them again" };
    }
    if (verdict && verdict.suggestedStarts?.length) {
      return { step: "plan", title: "Try the dates the rules suggested", body: verdict.suggestion || "", prompt: "Yes, try the dates the arbiter suggested.", button: "Try those dates" };
    }
    if (verdict) {
      return { step: "plan", title: "Change the plan", body: verdict.suggestion || verdict.summary, prompt: "What could we change so it works for everyone?", button: "Ask what to change" };
    }
    return { step: "plan", title: "Plan the weekend", body: "Huddle's agent asks the ferry, the guesthouse and the scooter rental for this Friday to Sunday, each on its own website. Watch the live wire.", prompt: "Plan our Lantern Isle weekend, this Friday to Sunday.", button: "Plan our weekend" };
  }

  /**
   * Draw the step guide and the next-step card.
   *
   * :param page: App.page.
   */
  renderNext(page) {
    const card = document.querySelector("#next-card");
    if (!card) {
      return;
    }
    const next = this.nextStep(page);
    const order = ["connect", "plan", "negotiate", "lock", "book"];
    const at = order.indexOf(next.step);
    for (const item of document.querySelectorAll("#stepper [data-step]")) {
      const index = order.indexOf(item.dataset.step);
      item.classList.toggle("done", index < at);
      item.classList.toggle("current", index === at);
      item.toggleAttribute("aria-current", index === at);
    }
    const busy = !!document.querySelector("[data-turn-active='true']");
    if (busy && this.waiting && this.waiting.until > Date.now()) {
      const left = Math.max(1, Math.round((this.waiting.until - Date.now()) / 1000));
      next.title = `Pausing for ${this.waiting.host}'s rate limit`;
      next.body = `Your AI provider's plan allows only a few requests a minute, so Huddle waits ${left} s and carries on by itself. Nothing is lost.`;
    }
    const key = JSON.stringify([next, busy]);
    if (key === this.lastNext) {
      return;
    }
    this.lastNext = key;
    document.querySelector("#next-eyebrow").textContent = `Step ${at + 1} of 5`;
    document.querySelector("#next-title").textContent = next.title;
    document.querySelector("#next-body").textContent = next.body || "";
    const action = document.querySelector("#next-action");
    action.replaceChildren();
    card.classList.toggle("busy", busy);
    if (next.form) {
      action.append(this.keyForm());
    } else if (next.prompt) {
      const button = HuddleView.el("button", busy ? "Huddle is working…" : next.button, "big", { type: "button", id: "next-button" });
      button.disabled = busy;
      button.addEventListener("click", () => HuddleView.send(next.prompt));
      action.append(button);
    }
  }

  /**
   * The form that connects a visitor's own key through the runtime's settings, which
   * keep it in this browser and send it only to the provider.
   *
   * :return: The form.
   */
  keyForm() {
    const form = HuddleView.el("form", "", "key-form");
    const label = HuddleView.el("label", "Your API key", "", { for: "quick-key" });
    const row = HuddleView.el("div", "", "key-row");
    const input = HuddleView.el("input", "", "", { id: "quick-key", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "gsk_…, sk-…, AIza… or another provider's key" });
    const submit = HuddleView.el("button", "Connect", "big", { type: "submit" });
    row.append(input, submit);
    const links = HuddleView.el("p", "", "tiny key-links");
    links.append(
      document.createTextNode("Free keys: "),
      HuddleView.el("a", "Groq ↗", "", { href: "https://console.groq.com/keys", target: "_blank", rel: "noopener" }),
      document.createTextNode(" · "),
      HuddleView.el("a", "Google AI Studio ↗", "", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener" }),
      document.createTextNode(". OpenAI, Anthropic, OpenRouter and Otari work too. On a free plan with a low per-minute limit, Huddle pauses between steps and carries on by itself."),
    );
    const note = HuddleView.el("p", "", "small field-error", { role: "alert" });
    note.hidden = true;
    form.append(label, row, links, note);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      HuddleView.connect(input.value.trim(), note);
    });
    return form;
  }

  /**
   * Put a key in the runtime's own settings form and save it, as a visitor would there.
   * The runtime recognises the provider from the key and reloads the page.
   *
   * :param key: The key.
   * :param note: Where to say what went wrong.
   */
  static connect(key, note) {
    const field = document.querySelector("#ns-key");
    const say = (text) => {
      note.textContent = text;
      note.hidden = !text;
    };
    if (!key) {
      say("Paste a key first.");
      return;
    }
    if (!field) {
      say("The chat's settings haven't loaded. Reload the page and try again.");
      return;
    }
    say("");
    for (const details of document.querySelectorAll("#agent-app details.ns-settings")) {
      details.open = true;
    }
    field.value = key;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    setTimeout(() => {
      document.querySelector("#ns-apply")?.click();
      // A key the runtime doesn't recognise needs a provider URL and a model: those
      // fields are now open in the chat's settings.
      setTimeout(() => {
        say("Huddle needs a little more for this key: finish in the AI model settings in the chat, then press Save and start.");
        document.querySelector("#agent-app .ns-settings")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 2500);
    }, 150);
  }

  /**
   * Send a message to Huddle's agent, as if the visitor typed it.
   *
   * :param text: The message.
   */
  static send(text) {
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) {
      return;
    }
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (!send.disabled) {
      send.click();
    }
  }

  /**
   * Draw the group: the two group tabs, the friends, and the invite tools of the
   * visitor's own group.
   *
   * :param page: App.page.
   */
  renderGroup(page) {
    const own = page.mode === "own";
    for (const tab of document.querySelectorAll("[data-group-tab]")) {
      const selected = tab.dataset.groupTab === page.mode;
      tab.setAttribute("aria-selected", String(selected));
      tab.classList.toggle("on", selected);
    }
    document.querySelector("#example-tools").hidden = own;
    document.querySelector("#own-tools").hidden = !own;
    document.querySelector("#group-note").textContent = own
      ? `${page.own.group.tripName}. Each friend sealed their brief on their own phone. This page keeps them encrypted and opens them only for the arbiter.`
      : "An example group of four. Open a brief to see or change it, as that friend would on their own phone. Only the arbiter reads it: not the assistant, not the sellers.";
    const list = document.querySelector("#friends");
    list.replaceChildren();
    for (const brief of page.vault) {
      const card = HuddleView.el("li", "", "friend");
      const avatar = HuddleView.el("span", brief.name.trim().charAt(0).toUpperCase(), "avatar", { "aria-hidden": "true" });
      const who = HuddleView.el("span", "", "friend-who");
      who.append(HuddleView.el("span", own && brief.mine ? `${brief.name} (you)` : brief.name, "friend-name"));
      if (own && brief.sealedAt) {
        who.append(HuddleView.el("span", `Sealed ${HuddleView.ago(brief.sealedAt)} ${brief.mine ? "on this device" : "on their phone"}`, "muted tiny"));
      }
      card.append(avatar, who, HuddleView.el("span", "🔒 Sealed", "badge good"));
      if (!own) {
        const edit = HuddleView.el("button", "Open brief", "secondary small-button", { type: "button", "aria-label": `Open ${brief.name}'s private brief` });
        edit.addEventListener("click", () => this.openBrief(page, brief.id));
        card.append(edit);
      } else if (brief.mine) {
        const edit = HuddleView.el("button", "Change mine", "secondary small-button", { type: "button" });
        edit.addEventListener("click", () => this.openBrief(page, "mine"));
        card.append(edit);
      } else {
        const remove = HuddleView.el("button", "Remove", "secondary small-button", { type: "button", "aria-label": `Remove ${brief.name}'s brief` });
        remove.addEventListener("click", () => page.removeOwnFriend(brief.id));
        card.append(remove);
      }
      list.append(card);
    }
    if (own && page.vault.length < 2) {
      list.append(HuddleView.el("li", "Waiting for your friends' sealed briefs. Send them the invite link below.", "friend waiting"));
    }
    document.querySelector("#group-size").textContent = `${page.vault.length} ${page.vault.length === 1 ? "friend" : "friends"}`;
    if (own) {
      document.querySelector("#invite-link").textContent = page.inviteLink(new URL("./", document.baseURI).href);
    }
  }

  /**
   * Say how long ago a time was, in plain words.
   *
   * :param iso: The time.
   * :return: The words, such as "2 h ago".
   */
  static ago(iso) {
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (!Number.isFinite(minutes) || minutes < 1) {
      return "just now";
    }
    if (minutes < 60) {
      return `${minutes} min ago`;
    }
    const hours = Math.round(minutes / 60);
    return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
  }

  /**
   * Open a brief in a dialog. In the example group any brief can be read and changed; in
   * the visitor's own group only their own, which is sealed again when saved.
   *
   * :param page: App.page.
   * :param id: A friend's id, "mine" for the organizer's own brief, "new-group" to start
   *   a group, or null to add a friend to the example group.
   */
  openBrief(page, id) {
    const friday = Dates.comingFriday();
    const starting = id === "new-group";
    const mineEdit = id === "mine";
    const existing = mineEdit ? page.vault.find((each) => each.mine) : page.vault.find((each) => each.id === id);
    const brief = existing || { id: `friend-${Date.now()}`, name: "", earliest: friday, latest: Dates.addDays(friday, 3), budget: 6000, needs: [] };
    const dialog = HuddleView.el("dialog", "", "brief-dialog", { "aria-labelledby": "brief-title" });
    const form = HuddleView.el("form", "", "", { method: "dialog" });
    const title = starting ? "Start your own Huddle" : mineEdit ? "Your private brief" : existing ? `${brief.name}'s private brief` : "Add a friend";
    form.append(
      HuddleView.el("h2", title, "", { id: "brief-title" }),
      HuddleView.el("p", starting
        ? "Name the trip and fill in your own brief. It's sealed to your group's new key on this device. Then send your friends the invite link: each one seals their brief on their own phone."
        : "Only the arbiter reads this. The assistant and the sellers never see it.", "muted small"),
    );
    const field = (label, input) => {
      const wrap = HuddleView.el("div", "", "field");
      input.id = `brief-${input.name}`;
      wrap.append(HuddleView.el("label", label, "", { for: input.id }), input);
      return wrap;
    };
    const trip = HuddleView.el("input", "", "", { name: "trip", maxlength: "60" });
    trip.value = "Lantern Isle weekend";
    const name = HuddleView.el("input", "", "", { name: "name", maxlength: "30", required: "" });
    name.value = brief.name;
    const earliest = HuddleView.el("input", "", "", { name: "earliest", type: "date" });
    earliest.value = brief.earliest;
    const latest = HuddleView.el("input", "", "", { name: "latest", type: "date" });
    latest.value = brief.latest;
    const budget = HuddleView.el("input", "", "", { name: "budget", type: "number", min: "0", step: "100", inputmode: "numeric" });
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
    const save = HuddleView.el("button", starting ? "Seal my brief and make the invite" : "Seal this brief", "", { type: "submit", value: "save" });
    const cancel = HuddleView.el("button", "Close", "secondary", { type: "button" });
    cancel.addEventListener("click", () => dialog.close());
    const remove = HuddleView.el("button", "Remove from the group", "secondary", { type: "button" });
    remove.hidden = page.mode === "own" || !existing || page.vault.length <= 2;
    remove.addEventListener("click", () => {
      page.setBriefs(page.vault.filter((each) => each.id !== brief.id));
      dialog.close();
    });
    const grid = HuddleView.el("div", "", "form-grid");
    if (starting) {
      grid.append(field("Trip name", trip));
    }
    grid.append(field(starting || mineEdit ? "Your name" : "Name", name), field("Budget for the whole trip (₹)", budget), field("Free from", earliest), field("Back by", latest));
    const actions = HuddleView.el("div", "", "actions");
    actions.append(save, cancel, remove);
    form.append(grid, needs, error, actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const updated = {
        id: brief.id,
        name: name.value.trim(),
        earliest: earliest.value,
        latest: latest.value,
        budget: Number.parseInt(budget.value, 10),
        needs: [...form.querySelectorAll('input[name="needs"]:checked')].map((box) => box.value),
      };
      save.disabled = true;
      let done;
      if (starting) {
        done = await page.startOwnGroup(trip.value.trim(), updated);
      } else if (mineEdit) {
        done = await page.resealMine(updated);
      } else {
        done = page.setBriefs(existing ? page.vault.map((each) => (each.id === brief.id ? updated : each)) : [...page.vault, updated]);
      }
      save.disabled = false;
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
   * Draw the live wire: Huddle on the left, the three sellers on the right, and on each
   * line what Huddle asked and what the seller answered in the latest round.
   *
   * :param page: App.page.
   */
  renderWire(page) {
    const holder = document.querySelector("#wire");
    if (!holder) {
      return;
    }
    const round = page.current();
    const svg = HuddleView.svg("svg", { viewBox: "0 0 700 300", role: "img", "aria-labelledby": "wire-title" });
    svg.append(HuddleView.svg("title", { id: "wire-title" }, round ? `Round ${page.rounds.length}: what Huddle asked each seller and what each answered` : "Huddle and the three seller sites, before any round"));
    const sellerY = { ferry: 50, stay: 150, wheels: 250 };
    const hub = HuddleView.svg("g", { class: "wire-hub" });
    hub.append(
      HuddleView.svg("rect", { x: 10, y: 100, width: 150, height: 100, rx: 18 }),
      HuddleView.svg("text", { x: 85, y: 138, "text-anchor": "middle", class: "wire-hub-title" }, "Huddle"),
      HuddleView.svg("text", { x: 85, y: 158, "text-anchor": "middle", class: "wire-hub-sub" }, `${page.vault.length} sealed briefs`),
      HuddleView.svg("text", { x: 85, y: 176, "text-anchor": "middle", class: "wire-hub-sub" }, "arbiter: rules, not AI"),
    );
    svg.append(hub);
    for (const kind of Arbiter.KINDS) {
      const y = sellerY[kind];
      const offer = round?.offers[kind];
      const asked = round?.requests[kind];
      const state = !round || !asked ? "idle" : !offer ? "waiting" : { Q: "quote", A: "accepted", C: "counter", X: "refused" }[offer.status];
      svg.append(HuddleView.svg("path", { d: `M160 150 C 270 150, 330 ${y}, 486 ${y}`, class: `wire-line wire-${state}` }));
      if (asked) {
        svg.append(HuddleView.svg("text", { x: 322, y: y === 150 ? 140 : y < 150 ? y - 8 : y + 18, "text-anchor": "middle", class: "wire-ask" }, `→ ${HuddleView.clip(asked, 36)}`));
      }
      const node = HuddleView.svg("g", { class: `wire-node wire-${state}` });
      node.append(
        HuddleView.svg("rect", { x: 486, y: y - 34, width: 208, height: 68, rx: 14 }),
        HuddleView.svg("text", { x: 500, y: y - 10, class: "wire-node-title" }, `${SELLERS[kind].emoji} ${SELLERS[kind].name}`),
        HuddleView.svg("text", { x: 500, y: y + 10, class: "wire-node-sub" }, offer ? `${STATUS[offer.status].words}${offer.status === "X" ? "" : ` · ${HuddleView.rupees(offer.total)}`}` : asked ? "Working on its own site…" : "Own site, own rules"),
        HuddleView.svg("text", { x: 500, y: y + 26, class: "wire-node-code" }, offer ? HuddleView.clip(offer.code, 33) : new URL(SELLERS[kind].site, document.baseURI).host),
      );
      svg.append(node);
    }
    holder.replaceChildren(svg);
    const caption = document.querySelector("#wire-caption");
    if (caption) {
      caption.textContent = round?.verdict ? round.verdict.summary : round ? "Waiting for the sellers' offer codes." : "No round yet. Ask Huddle to plan, and each request and offer code shows here as it happens.";
    }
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
      board.append(HuddleView.el("p", "No offers yet. Each round of offers appears here as the sellers answer.", "empty"));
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
        row.append(HuddleView.el("span", "Waiting", "badge pulse"), HuddleView.el("span", "", "offer-total"));
      } else {
        const total = HuddleView.el("span", "", "offer-total");
        if (round.was?.[kind] && offer.status !== "X") {
          total.append(HuddleView.el("s", HuddleView.rupees(round.was[kind]), "was"), document.createTextNode(` ${HuddleView.rupees(offer.total)}`));
        } else {
          total.textContent = offer.status === "X" ? "—" : HuddleView.rupees(offer.total);
        }
        row.append(HuddleView.el("span", STATUS[offer.status].words, `badge ${STATUS[offer.status].tone}`), total, HuddleView.el("code", offer.code, "offer-code", { title: "HUD1 offer code: every term and the total, with a check" }));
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
   * The deal's list total and what the negotiation saved, from the round's offers.
   *
   * :param round: The deal's round.
   * :param total: The deal's total.
   * :return: {list, saved}.
   */
  static savings(round, total) {
    const list = Arbiter.KINDS.filter((kind) => round.offers[kind]).reduce((sum, kind) => sum + (round.was?.[kind] || round.offers[kind].total), 0);
    return { list: list, saved: Math.max(0, list - total) };
  }

  /**
   * Draw the deal receipt: ready to lock, or locked with its bookings.
   *
   * :param page: App.page.
   * :return: The card, or null when there is no deal yet.
   */
  dealCard(page) {
    const ready = page.checkLock();
    if (!page.deal && !ready.ok) {
      return null;
    }
    const round = page.deal ? [...page.rounds].reverse().find((each) => each.verdict?.status === "deal_ready") || page.current() : ready.round;
    const total = page.deal ? page.deal.total : ready.verdict.total;
    const trip = page.deal ? page.deal.trip : ready.round.trip;
    const { list, saved } = HuddleView.savings(round, total);
    const card = HuddleView.el("article", "", page.deal ? "deal locked" : "deal");
    const top = HuddleView.el("div", "", "deal-top");
    const left = HuddleView.el("div");
    left.append(
      HuddleView.el("p", page.deal ? `Deal locked · ${page.deal.reference}` : "Deal ready · fits everyone", "eyebrow"),
      HuddleView.el("h3", `${Dates.short(trip.start)} → ${Dates.short(trip.end)} · ${trip.nights} nights on Lantern Isle`),
    );
    const figure = HuddleView.el("div", "", "deal-figure");
    figure.append(HuddleView.el("span", HuddleView.rupees(total), "deal-total"));
    if (saved) {
      figure.append(HuddleView.el("span", `saved ${HuddleView.rupees(saved)} on ${HuddleView.rupees(list)}`, "deal-saved"));
    }
    top.append(left, figure);
    card.append(top);
    const lines = HuddleView.el("ul", "", "receipt");
    for (const kind of Arbiter.KINDS) {
      const offer = round.offers[kind];
      if (!offer) {
        continue;
      }
      const line = HuddleView.el("li");
      line.append(HuddleView.el("span", `${SELLERS[kind].emoji} ${SELLERS[kind].name}`), HuddleView.el("span", STATUS[offer.status].words, `badge ${STATUS[offer.status].tone}`), HuddleView.el("strong", HuddleView.rupees(offer.total)));
      lines.append(line);
    }
    card.append(lines);
    const shares = HuddleView.el("ul", "", "shares", { "aria-label": "Each friend's share" });
    for (const share of (page.deal || ready.verdict).shares) {
      const item = HuddleView.el("li");
      item.append(HuddleView.el("span", share.name.charAt(0).toUpperCase(), "avatar small", { "aria-hidden": "true" }), HuddleView.el("span", share.name), HuddleView.el("strong", HuddleView.rupees(share.share)), HuddleView.el("span", "✓ within budget", "fit-tag"));
      shares.append(item);
    }
    card.append(shares);
    if (page.deal) {
      const bookings = HuddleView.el("ol", "", "bookings");
      for (const code of page.deal.codes) {
        const kind = Arbiter.KINDS.find((each) => code.includes(`-${Arbiter.SELLER_OF_KIND[each]}-`));
        const item = HuddleView.el("li");
        item.append(HuddleView.el("a", `Book on ${SELLERS[kind].name}'s site`, "", { href: `${SELLERS[kind].site}?offer=${encodeURIComponent(code)}#offer`, target: "_blank", rel: "noopener" }), document.createTextNode(" or ask Huddle to book it for you."));
        bookings.append(item);
      }
      card.append(HuddleView.el("p", "Each seller books on its own site, in its own window, where you type your details. Huddle only passes on the offer code.", "small"), bookings);
    } else {
      const lock = HuddleView.el("button", "Lock the deal", "", { type: "button", id: "lock-deal" });
      lock.addEventListener("click", () => document.dispatchEvent(new CustomEvent("huddle:lock")));
      card.append(lock, HuddleView.el("p", "Each friend approves their own share before anything is locked. Nothing is booked yet.", "small muted"));
    }
    return card;
  }

  /**
   * Draw the privacy ledger's totals and its latest entries.
   *
   * :param ledger: The PrivacyLedger.
   */
  renderLedger(ledger) {
    const panel = document.querySelector("#ledger");
    if (!panel) {
      return;
    }
    const totals = ledger.totals();
    panel.classList.toggle("leaked", totals.leaks > 0);
    document.querySelector("#ledger-messages").textContent = String(totals.messages);
    document.querySelector("#ledger-agents").textContent = String(Object.keys(totals.byAgent).length);
    document.querySelector("#ledger-leaks").textContent = String(totals.leaks);
    document.querySelector("#ledger-verdict").textContent = !totals.messages
      ? "Nothing has left this page for an AI yet. Every message will be listed here and checked against the sealed budgets."
      : totals.leaks
        ? `${totals.leaks} message${totals.leaks === 1 ? "" : "s"} held a number equal to a sealed budget. The log below shows which.`
        : `None of the ${totals.messages} messages sent to an AI held a sealed budget, in any way of writing it.`;
    const log = document.querySelector("#ledger-log");
    log.replaceChildren();
    for (const entry of [...ledger.entries].reverse().slice(0, 40)) {
      const item = HuddleView.el("li", "", entry.leaks ? "leak" : "");
      const head = HuddleView.el("div", "", "ledger-head");
      head.append(
        HuddleView.el("strong", entry.agent),
        HuddleView.el("span", entry.leaks ? "✕ held a budget" : "✓ no budget", entry.leaks ? "badge bad" : "badge good"),
      );
      item.append(
        head,
        HuddleView.el("span", `${new Date(entry.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} · to ${entry.host} · ${entry.chars.toLocaleString("en-IN")} characters`, "tiny muted"),
        HuddleView.el("q", HuddleView.clip(entry.asked, 140), "ledger-ask"),
      );
      log.append(item);
    }
  }

  /**
   * Draw the seller cards, with each site's conformance result when the build has one.
   */
  async renderSellers() {
    const list = document.querySelector("#seller-cards");
    let trust = {};
    try {
      const response = await fetch(new URL("../trust.json", import.meta.url));
      trust = response.ok ? await response.json() : {};
    } catch {
      trust = {};
    }
    this.trust = trust;
    const facts = {
      ferry: ["Fixed fares: it never haggles", "Two sailings each way", "Friday's evening boat is nearly full"],
      stay: ["Sea-view, garden and bunk rooms", "Weekend rate on Friday and Saturday", "Answers bids with its own private floor"],
      wheels: ["Twin scooters and e-bikes", "Day rates", "Answers bids with its own private floor"],
    };
    list.replaceChildren();
    for (const kind of Arbiter.KINDS) {
      const seller = SELLERS[kind];
      const check = trust.sites?.[kind];
      const card = HuddleView.el("article", "", `card seller seller-${kind}`);
      const head = HuddleView.el("div", "", "seller-head");
      const titles = HuddleView.el("div");
      titles.append(HuddleView.el("h3", seller.name), HuddleView.el("p", seller.what, "muted small"));
      head.append(HuddleView.el("span", seller.emoji, "seller-emoji", { "aria-hidden": "true" }), titles);
      const list2 = HuddleView.el("ul", "", "seller-facts");
      for (const fact of facts[kind]) {
        list2.append(HuddleView.el("li", fact));
      }
      const links = HuddleView.el("p", "", "small seller-links");
      links.append(HuddleView.el("a", "Visit the site ↗", "", { href: seller.site, target: "_blank", rel: "noopener" }), HuddleView.el("a", "Its agent network", "", { href: `${seller.network}.network.json`, target: "_blank", rel: "noopener" }));
      card.append(
        head,
        HuddleView.el("p", check ? `${check.result === "PASS" ? "✓ Passes" : "✕ Fails"} the official agentic-web check · ${check.checked}` : "Official agentic-web check: runs in CI on every deploy", check?.result === "PASS" ? "badge good" : "badge"),
        list2,
        links,
      );
      list.append(card);
    }
  }
}

const view = new HuddleView();
if (typeof document !== "undefined") {
  // Keep the next-step button in step with the agent: disabled while it works.
  setInterval(() => view.renderNext(App.page), 600);
  window.addEventListener("huddle:ratelimit", (event) => {
    view.waiting = { host: event.detail.host, until: Date.now() + event.detail.seconds * 1000 };
  });
  window.addEventListener("huddle:ratelimit-done", () => {
    view.waiting = null;
  });
  App.page.view = view;
  view.render(App.page);
  view.renderSellers();
  App.ready.then(() => view.render(App.page));
  const status = document.querySelector("#invite-status");
  const base = () => new URL("./", document.baseURI).href;
  document.querySelector("#add-friend")?.addEventListener("click", () => view.openBrief(App.page, null));
  document.querySelector("#reset-group")?.addEventListener("click", () => {
    App.page.setBriefs(App.page.constructor.sampleGroup());
  });
  document.querySelector("#reset-board")?.addEventListener("click", () => {
    App.page.resetRounds();
    App.page.render();
  });
  for (const tab of document.querySelectorAll("[data-group-tab]")) {
    tab.addEventListener("click", async () => {
      if (tab.dataset.groupTab === "example") {
        App.page.useExample();
      } else if (App.page.own) {
        await App.page.openOwn();
      } else {
        view.openBrief(App.page, "new-group");
      }
    });
  }
  document.querySelector("#start-own")?.addEventListener("click", () => {
    if (App.page.own) {
      App.page.openOwn();
    } else {
      view.openBrief(App.page, "new-group");
    }
  });
  document.querySelector("#invite-copy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(App.page.inviteLink(base()));
      status.textContent = "Invite link copied. Paste it in your group chat.";
    } catch {
      status.textContent = "Select the link and copy it.";
    }
  });
  const share = document.querySelector("#invite-share");
  if (share) {
    share.hidden = !navigator.share;
    share.addEventListener("click", () => navigator.share({ title: "Join our Huddle", text: `Seal your brief for ${App.page.own?.group.tripName || "our trip"}. Only the arbiter can open it.`, url: App.page.inviteLink(base()) }).catch(() => {}));
  }
  document.querySelector("#paste-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.querySelector("#paste-sealed");
    const done = await App.page.addSealed(input.value);
    status.textContent = done.ok ? `${done.name}'s brief is in${done.replaced ? ", replacing their earlier one" : ""}. It stays sealed.` : done.reason;
    if (done.ok) {
      input.value = "";
    }
  });
  document.querySelector("#forget-group")?.addEventListener("click", () => {
    if (confirm("Delete your group and its sealed briefs from this browser?")) {
      App.page.forgetOwnGroup();
    }
  });
  // A friend's sealed brief arrives as a link to this page: add it, then take it out of
  // the address bar.
  const arrive = async () => {
    if (!location.hash.startsWith("#sealed=")) {
      return;
    }
    const done = await App.page.addSealed(location.hash);
    history.replaceState(null, "", `${location.pathname}${location.search}#try`);
    document.querySelector("#try")?.scrollIntoView();
    status.textContent = done.ok ? `${done.name}'s sealed brief arrived${done.replaced ? " and replaced their earlier one" : ""}.` : done.reason;
  };
  App.ready.then(arrive);
  window.addEventListener("hashchange", () => App.ready.then(arrive));
}
export { view, HuddleView };
