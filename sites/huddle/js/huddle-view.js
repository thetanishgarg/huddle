// Draws Huddle's page: the group and its invites, the live wire between Huddle and the
// sellers, the negotiation board, the deal receipt, the privacy ledger and the sellers.
// It reads App.page and calls its methods; it holds no rules of its own.
import { App, SELLERS } from "./huddle-page.js";
import { Arbiter } from "./arbiter.js";
import { Dates } from "./shared/dates.js";
import { RateLimit } from "./shared/rate-limit.js";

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
    this.renderFlow(page);
  }

  /**
   * Record the agent's state, from site.js once the runtime has started.
   *
   * :param state: {ready, needsKey, failed}.
   */
  setAssistant(state) {
    this.assistant = { ...this.assistant, ...state };
    this.renderFlow(App.page);
  }

  /** The steps in order. */
  static STEPS = ["key", "crew", "plan", "deal", "book", "photo"];

  /**
   * The step the trip has reached, from the agent and the board.
   *
   * :param page: App.page.
   * :return: One of STEPS.
   */
  /**
   * True when the provider refused the key before any offer came back.
   *
   * :param page: App.page.
   * :return: True or false.
   */
  keyRefused(page) {
    return !!this.providerError && [401, 403].includes(this.providerError.status) && !page.rounds.length;
  }

  reached(page) {
    const assistant = this.assistant || {};
    if (!assistant.ready || assistant.needsKey || this.keyRefused(page)) {
      return "key";
    }
    if (page.deal) {
      return "book";
    }
    if (page.checkLock().ok) {
      return "deal";
    }
    if (page.rounds.length || this.planning) {
      return "plan";
    }
    return "crew";
  }

  /**
   * What the action bar offers on a screen: buttons, and the agent's line.
   *
   * :param page: App.page.
   * :param screen: The screen shown.
   * :param busy: True while the agent works.
   * :return: {title (for tests and screen readers), buttons: [{label, prompt, go, primary, lock}]}.
   */
  actions(page, screen, busy) {
    const round = page.current();
    const verdict = round?.verdict;
    if (screen === "key") {
      return { title: "Connect an AI model", buttons: [] };
    }
    if (screen === "crew") {
      const short = page.vault.length < 2;
      return { title: "Plan the weekend", buttons: [{ label: short ? "WAITING FOR THE CREW" : "PLAN THE WEEKEND →", prompt: "Plan our Lantern Isle weekend, this Friday to Sunday.", primary: true, disabled: short, sellers: true }] };
    }
    if ((screen === "plan" || screen === "deal") && page.deal) {
      return { title: "Book with each seller", buttons: [{ label: "BACK TO BOOKING →", go: "book", primary: true }] };
    }
    if (screen === "plan") {
      const back = { label: "CHANGE THE CREW", go: "crew" };
      if (busy) {
        return { title: "Huddle is negotiating", buttons: [back] };
      }
      if (!round) {
        const retry = { label: "TRY AGAIN →", prompt: "Plan our Lantern Isle weekend, this Friday to Sunday.", primary: true, sellers: true };
        return { title: "Plan the weekend", buttons: this.providerError ? [{ label: "CHANGE THE KEY", go: "key", primary: true }, { ...retry, primary: false }] : [retry, back] };
      }
      if (!verdict) {
        const missing = Object.keys(round.requests).filter((kind) => !round.offers[kind]).length;
        const label = !missing ? "SETTLE THE ROUND →" : missing === Object.keys(round.requests).length ? "ASK THE SELLERS AGAIN →" : `ASK THE ${missing} MISSING →`;
        return { title: "Ask the sellers again", buttons: [{ label: label, prompt: missing ? "Ask the sellers that haven't answered, then settle." : "Settle the round with the offers we have.", primary: true, sellers: true, retry: true }, back] };
      }
      if (verdict.status === "over_budget") {
        return { title: "Send the bids", buttons: [{ label: "SEND THE BIDS →", prompt: "Go ahead and send the bids.", primary: true, sellers: true }, back] };
      }
      if (verdict.status === "waiting") {
        return { title: "Ask the sellers again", buttons: [{ label: "ASK AGAIN →", prompt: "Ask the sellers that haven't answered again, then settle.", primary: true, sellers: true, retry: true }, back] };
      }
      if (verdict.suggestedStarts?.length) {
        return { title: "Try the dates the rules suggested", buttons: [{ label: `TRY ${Dates.short(verdict.suggestedStarts[0]).toUpperCase()} →`, prompt: "Yes, try the dates the arbiter suggested.", primary: true, sellers: true }, back] };
      }
      return { title: "Change the plan", buttons: [{ label: "WHAT COULD WE CHANGE?", prompt: "What could we change so it works for everyone?", primary: true }, back] };
    }
    if (screen === "deal") {
      return { title: "Everyone approves the deal", buttons: [{ label: "LOCK IT IN →", prompt: "Lock the deal.", primary: true }, { label: "SEE THE ROUNDS", go: "plan" }] };
    }
    if (screen === "book") {
      if (Arbiter.KINDS.every((kind) => this.booked(page)[kind])) {
        return { title: "Add the group photo", buttons: [{ label: "ADD THE GROUP PHOTO →", go: "photo", primary: true }] };
      }
      return { title: "Book with each seller", buttons: [{ label: "BOOK EVERYTHING →", prompt: "Book everything for us.", primary: true }, { label: "ADD THE GROUP PHOTO", go: "photo" }] };
    }
    return { title: "Add the group photo", buttons: [{ label: "← BACK TO THE TRIP", go: this.reached(page) }] };
  }

  /** How many times Huddle carries a stalled round on by itself. */
  static AUTO_TRIES = 3;

  /**
   * After a turn that asked the sellers, carry the round on by itself when it stopped
   * before the rules settled it, as a free AI key's per-minute limit can make it. Each
   * new message gets its own time, and asks only the sellers still missing.
   *
   * :param page: App.page.
   */
  turnEnded(page) {
    const watch = this.watch;
    if (!watch) {
      return;
    }
    const round = page.current();
    const settled = round && round.verdict && (round !== watch.round || round.verdict !== watch.verdict) && round.verdict.status !== "waiting";
    const started = page.rounds.length > watch.rounds || (round && round === watch.round);
    // A refused key or request won't get better by asking again, so don't.
    const refused = this.providerError && this.providerError.status < 500;
    if (settled || !started || this.daily || refused || watch.tries >= HuddleView.AUTO_TRIES) {
      this.watch = settled ? null : watch;
      return;
    }
    const missing = Object.keys(round.requests).filter((kind) => !round.offers[kind]).length;
    this.continuePrompt = round.verdict?.status === "over_budget" && round.verdict === watch.verdict
      ? "Go ahead and send the bids to the sellers that haven't answered, then settle."
      : missing ? "Ask the sellers that haven't answered, then settle." : "Settle the round with the offers we have.";
    this.continueAt = Date.now() + (this.limited ? 20000 : 4000);
  }

  /**
   * The agent's latest reply in the chat, as plain text.
   *
   * :return: The text, or "".
   */
  lastReply() {
    const replies = [...document.querySelectorAll("#ns-msgs .ns-msg.bot:not(.ns-consent)")];
    return replies[replies.length - 1]?.innerText?.replace(/\s+/g, " ").trim() || "";
  }

  /**
   * The agent's latest words for the action bar.
   *
   * :param busy: True while the agent works.
   * :return: The text.
   */
  agentLine(busy) {
    if (!busy && this.providerError) {
      return `${HuddleView.providerName(this.providerError.host)} refused the request (${this.providerError.status}): ${HuddleView.clip(this.providerError.message || "no reason given", 110)}`;
    }
    if (!busy && this.continueAt) {
      return `Your provider asked for a pause. Huddle carries on by itself in ${Math.max(1, Math.round((this.continueAt - Date.now()) / 1000))} s.`;
    }
    if (this.waiting && this.waiting.until > Date.now()) {
      return `Your provider asked for a pause. Carrying on in ${Math.max(1, Math.round((this.waiting.until - Date.now()) / 1000))} s.`;
    }
    if (document.querySelector("#agent-app .ns-consent-actions")) {
      return "Allow each seller in the agent console below.";
    }
    const replies = [...document.querySelectorAll("#ns-msgs .ns-msg.bot:not(.ns-consent)")];
    const last = replies[replies.length - 1];
    const text = last?.innerText?.replace(/\s+/g, " ").trim() || "";
    if (busy) {
      return text && last?.classList.contains("ns-turn-status") ? text : "Talking to the sellers' agents…";
    }
    if (!this.assistant?.ready || this.assistant?.needsKey) {
      return "Waiting for your key.";
    }
    return HuddleView.clip(text || "Ready when you are.", 150);
  }

  /**
   * Show the screen for the step, and the action bar under it.
   *
   * :param page: App.page.
   */
  renderFlow(page) {
    const app = document.querySelector("#app");
    if (!app) {
      return;
    }
    const reached = this.reached(page);
    if (reached !== this.lastReached) {
      this.viewing = null;
      this.lastReached = reached;
    }
    const screen = this.viewing || reached;
    app.dataset.screen = screen;
    for (const panel of app.querySelectorAll(".screen")) {
      panel.hidden = !panel.dataset.for.split(" ").includes(screen);
    }
    const at = HuddleView.STEPS.indexOf(reached);
    for (const item of document.querySelectorAll("#stepper [data-step]")) {
      const index = HuddleView.STEPS.indexOf(item.dataset.step);
      const open = item.dataset.step === "photo" ? at >= 4 : index <= at;
      const booked = item.dataset.step === "book" && Arbiter.KINDS.every((kind) => this.booked(page)[kind]);
      item.classList.toggle("done", index < at || booked);
      item.classList.toggle("current", item.dataset.step === screen);
      item.toggleAttribute("aria-current", item.dataset.step === screen);
      item.querySelector("button").disabled = !open;
    }
    const busy = !!document.querySelector("[data-turn-active='true']");
    if (screen === "plan" || screen === "deal") {
      this.renderDeck(page, busy);
    }
    if (screen === "book") {
      this.renderBook(page);
    }
    if (screen === "photo") {
      this.renderPostcard(page);
    }
    document.querySelector("#agent-says").textContent = this.agentLine(busy);
    const plan = this.actions(page, screen, busy);
    const key = JSON.stringify([plan, busy, screen]);
    if (key === this.lastActions) {
      return;
    }
    this.lastActions = key;
    document.querySelector("#next-eyebrow").textContent = `Step ${HuddleView.STEPS.indexOf(screen) + 1} of 6`;
    document.querySelector("#next-title").textContent = plan.title;
    const holder = document.querySelector("#next-action");
    holder.replaceChildren();
    for (const action of plan.buttons) {
      const button = HuddleView.el("button", busy && action.prompt ? "WORKING…" : action.label, `btn ${action.primary ? "btn-lime" : "btn-ghost"} btn-lg`, { type: "button" });
      if (action.primary) {
        button.id = "next-button";
      }
      button.disabled = !!action.disabled || (busy && !!action.prompt);
      button.addEventListener("click", () => {
        if (action.prompt) {
          this.planning = true;
          this.continueAt = null;
          const round = page.current();
          this.watch = action.sellers ? { rounds: page.rounds.length, round: round, verdict: round?.verdict || null, tries: action.retry ? (this.watch?.tries || 0) : 0 } : null;
          HuddleView.send(action.prompt);
          this.renderFlow(page);
        } else {
          this.viewing = action.go === this.reached(page) ? null : action.go;
          this.renderFlow(page);
          document.querySelector("#app").scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
      holder.append(button);
    }
  }

  /**
   * The negotiation deck: the round's headline, each seller's answer, and what comes next.
   *
   * :param page: App.page.
   * :param busy: True while the agent works.
   */
  renderDeck(page, busy) {
    const round = page.current();
    const verdict = round?.verdict;
    const ready = page.checkLock();
    let title = "ASKING THE SELLERS…";
    let body = "Huddle's agent is on the ferry's, the guesthouse's and the scooter rental's own websites.";
    const stalled = round && !verdict && !busy;
    if (!round && !busy) {
      title = this.providerError ? "YOUR AI KEY WAS REFUSED." : "LET'S TRY THAT AGAIN.";
      body = this.providerError
        ? `${HuddleView.providerName(this.providerError.host)} answered ${this.providerError.status}: ${this.providerError.message || "no reason given"}. Check the key, or connect another one.`
        : "The agent stopped before it asked the sellers. Try again.";
    } else if (stalled) {
      const answered = Object.keys(round.offers).length;
      title = answered ? `${answered} OF ${Object.keys(round.requests).length} ANSWERED.` : "THE SELLERS DIDN'T ANSWER.";
      body = this.daily
        ? "Your AI key's daily allowance is used up, so the provider stopped answering. Try again tomorrow, or use another key."
        : this.continueAt
        ? `Your AI provider asked Huddle to slow down, so it kept the answers that arrived and carries on by itself in ${Math.max(1, Math.round((this.continueAt - Date.now()) / 1000))} s.`
        : this.limited
        ? "Your AI key hit its provider's rate limit, so the round ran out of time. Huddle kept every answer that arrived: ask the rest when you're ready."
        : `The round stopped before every seller answered. ${HuddleView.clip(this.lastReply() || "", 160)}`.trim();
    } else if (verdict?.status === "unavailable") {
      title = `${Dates.short(round.trip.start).split(" ")[0].toUpperCase()}'S A NO-GO.`;
      body = `${verdict.summary} ${verdict.suggestion || ""}`;
    } else if (verdict?.status === "over_budget") {
      title = "OVER BUDGET. TIME TO HAGGLE.";
      body = `${verdict.summary} The rules worked out fair bids: ${verdict.bids.map((bid) => `${bid.seller} ${HuddleView.rupees(bid.bid)}`).join(", ")}.`;
    } else if (verdict?.status === "no_deal") {
      title = "NO FAIR DEAL ON THESE DATES.";
      body = verdict.summary;
    } else if (verdict?.status === "waiting") {
      title = "WAITING ON A SELLER.";
      body = verdict.summary;
    } else if (verdict?.status === "deal_ready" && page.deal) {
      title = `LOCKED. ${HuddleView.rupees(verdict.total)}.`;
      body = `The group locked deal ${page.deal.reference} from this round. Booking happens on each seller's own site.`;
    } else if (ready.ok) {
      const { saved } = HuddleView.savings(ready.round, ready.verdict.total);
      title = `${HuddleView.rupees(ready.verdict.total)}. EVERYONE'S IN.`;
      body = `Fits every friend's dates and budget${saved ? `, and the haggling saved ${HuddleView.rupees(saved)}` : ""}. Each friend approves their own share.`;
    }
    document.querySelector("#deck-eyebrow").textContent = round ? `ROUND ${page.rounds.length} · ${Dates.short(round.trip.start).toUpperCase()} → ${Dates.short(round.trip.end).toUpperCase()} · ${round.trip.people} PEOPLE` : busy ? "ROUND 1" : "READY";
    document.querySelector("#deck-title").textContent = title;
    document.querySelector("#deck-body").textContent = body;
    document.querySelector("#sellers-live").replaceChildren(...this.sellerRows(round));
    const side = document.querySelector("#deck-b");
    side.replaceChildren();
    if (round && !verdict) {
      side.append(HuddleView.el("p", busy ? "LIVE" : "WHAT HAPPENED", "deck-b-label"));
      if (busy && this.turnStarted) {
        const seconds = Math.round((Date.now() - this.turnStarted) / 1000);
        side.append(HuddleView.el("p", `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`, "deck-clock"));
      }
      for (const kind of Arbiter.KINDS) {
        const offer = round.offers[kind];
        const asked = round.requests[kind];
        side.append(HuddleView.el("p", `${offer ? "✓" : busy ? "…" : "✕"} ${SELLERS[kind].name}: ${offer ? "answered" : asked ? (busy ? "asked, waiting for its agent" : "no answer") : "not asked yet"}`, `deck-b-line ${offer ? "ok" : busy ? "" : "bad"}`));
      }
      if (this.waiting && this.waiting.until > Date.now()) {
        side.append(HuddleView.el("p", `Your provider asked for a pause: ${Math.max(1, Math.round((this.waiting.until - Date.now()) / 1000))} s`, "deck-b-line warn"));
      } else if (this.limited) {
        side.append(HuddleView.el("p", `Your provider limited this key ${this.limited} ${this.limited === 1 ? "time" : "times"}.`, "deck-b-line warn"));
      }
    } else if (ready.ok) {
      side.append(HuddleView.el("p", "THE SPLIT", "deck-b-label"));
      for (const share of ready.verdict.shares) {
        const row = HuddleView.el("p", "", "share-row");
        row.append(HuddleView.el("span", share.name.toUpperCase()), HuddleView.el("strong", HuddleView.rupees(share.share)), HuddleView.el("em", "✓"));
        side.append(row);
      }
    } else if (page.rounds.length > 1) {
      side.append(HuddleView.el("p", "EARLIER", "deck-b-label"));
      for (const [index, earlier] of page.rounds.slice(0, -1).entries()) {
        side.append(HuddleView.el("p", `R${index + 1} · ${Dates.short(earlier.trip.start).toUpperCase()} · ${(earlier.verdict?.status || "open").replace("_", " ").toUpperCase()}`, "deck-b-line"));
      }
    }
  }

  /**
   * One big row per seller: its name, its answer and its price.
   *
   * :param round: The round, or null.
   * :return: The rows.
   */
  sellerRows(round) {
    return Arbiter.KINDS.map((kind) => {
      const offer = round?.offers[kind];
      const live = !!document.querySelector("[data-turn-active='true']");
      const missing = !offer && round?.requests[kind] && !round.verdict && !live;
      const row = HuddleView.el("li", "", `seller-row ${offer ? `status-${offer.status}` : missing ? "status-X" : round?.requests[kind] ? "status-waiting" : ""}`);
      const price = HuddleView.el("span", "", "seller-price");
      if (offer && offer.status !== "X") {
        if (round.was?.[kind]) {
          price.append(HuddleView.el("s", HuddleView.rupees(round.was[kind])), document.createTextNode(" "));
        }
        price.append(document.createTextNode(HuddleView.rupees(offer.total)));
      }
      row.append(
        HuddleView.el("span", `${SELLERS[kind].emoji} ${SELLERS[kind].name.toUpperCase()}`, "seller-name"),
        HuddleView.el("span", offer ? STATUS[offer.status].words.toUpperCase() : missing ? "NO ANSWER" : round?.requests[kind] ? "ASKING…" : "—", "seller-status"),
        price,
      );
      return row;
    });
  }

  /** Each seller's booking reference prefix. */
  static REF_PREFIX = { ferry: "LF", stay: "DS", wheels: "SS" };

  /**
   * The booking references the sellers gave back for the locked deal, read from the chat.
   *
   * :param page: App.page.
   * :return: {kind: reference} for each seller that has booked.
   */
  booked(page) {
    if (!page.deal) {
      return {};
    }
    const text = [...document.querySelectorAll("#ns-msgs .ns-msg.bot")].map((each) => each.innerText).join(" ");
    const found = {};
    for (const kind of Arbiter.KINDS) {
      const match = text.match(new RegExp(`\\b${HuddleView.REF_PREFIX[kind]}-[0-9A-Z]{4}\\b`, "g"));
      if (match) {
        found[kind] = match[match.length - 1];
      }
    }
    return found;
  }

  /**
   * The booking screen: the locked deal and each seller to book with.
   *
   * :param page: App.page.
   */
  renderBook(page) {
    if (!page.deal) {
      return;
    }
    const booked = this.booked(page);
    const all = Arbiter.KINDS.every((kind) => booked[kind]);
    document.querySelector("#book-title").textContent = all ? "BOOKED. SEE YOU ON THE ISLAND." : `LOCKED IN. ${HuddleView.rupees(page.deal.total)}.`;
    document.querySelector("#book-body").textContent = all
      ? `Deal ${page.deal.reference}, ${Dates.short(page.deal.trip.start)} to ${Dates.short(page.deal.trip.end)}, ${HuddleView.rupees(page.deal.total)} for the group. Each seller confirmed on its own site.`
      : `Deal ${page.deal.reference}, ${Dates.short(page.deal.trip.start)} to ${Dates.short(page.deal.trip.end)}. Each seller books in its own window, where you type your own details. Nothing is charged.`;
    const round = [...page.rounds].reverse().find((each) => each.verdict?.status === "deal_ready") || page.current();
    const rows = this.sellerRows(round);
    Arbiter.KINDS.forEach((kind, index) => {
      if (booked[kind]) {
        rows[index].className = "seller-row status-A";
        rows[index].querySelector(".seller-status").textContent = `BOOKED · ${booked[kind]}`;
      }
    });
    document.querySelector("#book-sellers").replaceChildren(...rows);
  }

  /** This browser's storage key for the group photo. */
  static PHOTO_KEY = "huddle-photo-v1";

  /**
   * The postcard: the group photo with the trip on it.
   *
   * :param page: App.page.
   */
  renderPostcard(page) {
    const deal = page.deal || (page.checkLock().ok ? { total: page.checkLock().verdict.total, trip: page.checkLock().round.trip } : null);
    document.querySelector("#postcard-meta").textContent = deal
      ? `${Dates.short(deal.trip.start).toUpperCase()} – ${Dates.short(deal.trip.end).toUpperCase()} · ${page.vault.length} FRIENDS · ${HuddleView.rupees(deal.total)}`
      : `${page.vault.length} FRIENDS · TRIP TO BE PLANNED`;
    let photo = "";
    try {
      photo = localStorage.getItem(HuddleView.PHOTO_KEY) || "";
    } catch {
      photo = "";
    }
    const frame = document.querySelector("#postcard-photo");
    if (photo !== this.shownPhoto) {
      this.shownPhoto = photo;
      frame.replaceChildren(photo ? HuddleView.el("img", "", "", { src: photo, alt: "Your group photo" }) : HuddleView.el("span", "YOUR PHOTO HERE"));
    }
    document.querySelector("#photo-save").hidden = !photo;
    document.querySelector("#photo-clear").hidden = !photo;
  }

  /**
   * Keep a chosen photo on this device, made smaller so it fits in storage.
   *
   * :param file: The image file.
   * :return: A promise that resolves when it is saved.
   */
  static async keepPhoto(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.85);
    try {
      localStorage.setItem(HuddleView.PHOTO_KEY, url);
    } catch {
      sessionStorage.setItem(HuddleView.PHOTO_KEY, url);
    }
  }

  /**
   * Draw the postcard into an image and download it.
   */
  static async savePostcard() {
    const photo = localStorage.getItem(HuddleView.PHOTO_KEY);
    if (!photo) {
      return;
    }
    await document.fonts?.load?.("64px Anton");
    const image = new Image();
    image.src = photo;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1100;
    const draw = canvas.getContext("2d");
    draw.fillStyle = "#0a0a0a";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    const box = { x: 40, y: 40, w: 1520, h: 820 };
    const scale = Math.max(box.w / image.width, box.h / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    draw.save();
    draw.beginPath();
    draw.roundRect(box.x, box.y, box.w, box.h, 36);
    draw.clip();
    draw.drawImage(image, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
    draw.restore();
    draw.fillStyle = "#d9ff52";
    draw.font = "110px Anton, Impact, sans-serif";
    draw.fillText(document.querySelector("#postcard-title").textContent, 48, 1000);
    draw.fillStyle = "#f2f2f2";
    draw.font = "38px Anton, Impact, sans-serif";
    draw.fillText(document.querySelector("#postcard-meta").textContent, 52, 1060);
    draw.textAlign = "right";
    draw.fillStyle = "#d9ff52";
    draw.fillText("0 BUDGETS LEAKED · HUDDLE", 1552, 1060);
    const link = document.createElement("a");
    link.download = "huddle-postcard.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  /**
   * Put a key in the runtime's own settings form and save it, as a visitor would there.
   * The runtime recognises the provider from the key and reloads the page.
   *
   * :param key: The key.
   * :param note: Where to say what went wrong.
   */
  /**
   * Each provider's small, cheap model, best first. Huddle's agents only follow steps and
   * call tools, and small models answer faster and stay further inside free limits. A
   * model is used only when the provider's own model list has it.
   */
  static SMALL_MODELS = {
    "https://api.groq.com/openai/v1": ["openai/gpt-oss-20b"],
    "https://generativelanguage.googleapis.com/v1beta/openai": ["models/gemini-3.5-flash-lite", "models/gemini-3.1-flash-lite", "models/gemini-2.5-flash-lite"],
  };

  /**
   * A provider's name from its host, for messages.
   *
   * :param host: The host.
   * :return: The name.
   */
  static providerName(host) {
    return { "generativelanguage.googleapis.com": "Google", "api.groq.com": "Groq", "api.openai.com": "OpenAI", "api.anthropic.com": "Anthropic", "openrouter.ai": "OpenRouter" }[host] || host || "Your AI provider";
  }

  /**
   * Send one tiny request with a key and model, to see whether the provider takes them.
   * A per-minute limit still means the key works.
   *
   * :param router: The provider's address.
   * :param key: The visitor's key, sent only to that provider.
   * :param model: The model.
   * :return: {ok} or {ok: false, status, message}.
   */
  static async probe(router, key, model) {
    try {
      const response = await fetch(`${router.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: model, messages: [{ role: "user", content: "Reply with the word OK." }], max_tokens: 64 }),
      });
      if (response.ok || response.status === 429) {
        return { ok: true };
      }
      return { ok: false, status: response.status, message: RateLimit.errorText(await response.text().catch(() => "")) };
    } catch (error) {
      return { ok: false, status: 0, message: error.message };
    }
  }

  /**
   * The small model to use with a key, from its provider's model list.
   *
   * :param router: The provider's address.
   * :param key: The visitor's key, sent only to that provider.
   * :return: The model, or "" to keep the runtime's choice.
   */
  static async smallModel(router, key) {
    const wanted = HuddleView.SMALL_MODELS[router.replace(/\/$/, "")];
    if (!wanted) {
      return "";
    }
    try {
      const response = await fetch(`${router.replace(/\/$/, "")}/models`, { cache: "no-store", headers: { Authorization: `Bearer ${key}` } });
      if (!response.ok) {
        return "";
      }
      const body = await response.json();
      const ids = (body?.data || []).map((item) => String(item?.id || "").replace(/^models\//, ""));
      return wanted.find((model) => ids.includes(model.replace(/^models\//, ""))) || "";
    } catch {
      return "";
    }
  }

  /**
   * Put a key in the runtime's own settings form and save it, as a visitor would there.
   * The runtime recognises the provider from the key, Huddle picks that provider's small
   * model when it has one, and the runtime saves and reloads the page.
   *
   * :param key: The key.
   * :param note: Where to say what went wrong.
   */
  static async connect(key, note) {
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
      say("The agent's settings haven't loaded. Reload the page and try again.");
      return;
    }
    say("Connecting…");
    try {
      sessionStorage.setItem("huddle-go-app", "1");
    } catch {
      // The page then opens at the top after the reload.
    }
    for (const details of document.querySelectorAll("#agent-app details.ns-settings")) {
      details.open = true;
    }
    field.value = key;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const router = document.querySelector("#ns-router")?.value || "";
    const modelField = document.querySelector("#ns-model");
    const small = await HuddleView.smallModel(router, key);
    // Check the key with the small model first, then with the provider's default, so a
    // key that a model refuses still connects, and a refused key says why here.
    const named = [small, modelField?.value || ""].filter(Boolean);
    const candidates = [...new Set(named.flatMap((model) => (model.startsWith("models/") ? [model, model.slice(7)] : [model])))];
    let refusal = null;
    for (const model of /^https:/.test(router) ? candidates : []) {
      const checked = await HuddleView.probe(router, key, model);
      if (checked.ok) {
        refusal = null;
        if (modelField && modelField.value !== model) {
          modelField.value = model;
          modelField.dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      refusal = refusal || checked;
    }
    if (refusal) {
      const host = (() => {
        try {
          return new URL(router).host;
        } catch {
          return "";
        }
      })();
      say(`${HuddleView.providerName(host)} refused this key${refusal.status ? ` (${refusal.status})` : ""}: ${refusal.message || "no reason given"}`);
      return;
    }
    document.querySelector("#ns-apply")?.click();
    // A key the runtime doesn't recognise needs a provider URL and a model: those
    // fields are now open in the agent console's settings.
    setTimeout(() => {
      say("This key needs a provider address and a model: finish in the AI model settings in the agent console, then press Save and start.");
      document.querySelector("#agent-app .ns-settings")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 4000);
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
      ? `${page.own.group.tripName}. Budgets sealed on each phone. You only see locks.`
      : "Four friends, four budgets nobody said out loud. Only the rules can open them.";
    const list = document.querySelector("#friends");
    list.replaceChildren();
    for (const brief of page.vault) {
      const card = HuddleView.el("li", "", "friend");
      card.append(
        HuddleView.el("span", own && brief.mine ? `${brief.name.toUpperCase()} (YOU)` : brief.name.toUpperCase(), "friend-name"),
        HuddleView.el("span", own && brief.sealedAt ? `🔒 Sealed ${HuddleView.ago(brief.sealedAt)} ${brief.mine ? "on this device" : "on their phone"}` : "🔒 Budget sealed", "friend-sub"),
      );
      if (!own) {
        const edit = HuddleView.el("button", "OPEN", "chip", { type: "button", "aria-label": `Open ${brief.name}'s private brief` });
        edit.addEventListener("click", () => this.openBrief(page, brief.id));
        card.append(edit);
      } else if (brief.mine) {
        const edit = HuddleView.el("button", "EDIT", "chip", { type: "button" });
        edit.addEventListener("click", () => this.openBrief(page, "mine"));
        card.append(edit);
      } else {
        const remove = HuddleView.el("button", "REMOVE", "chip", { type: "button", "aria-label": `Remove ${brief.name}'s brief` });
        remove.addEventListener("click", () => page.removeOwnFriend(brief.id));
        card.append(remove);
      }
      list.append(card);
    }
    if (own && page.vault.length < 2) {
      list.append(HuddleView.el("li", "WAITING FOR YOUR CREW. Send the invite below.", "friend waiting"));
    }
    document.querySelector("#group-size").textContent = `${page.vault.length}`;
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
    const pill = document.querySelector("#leak-count");
    if (pill) {
      pill.textContent = String(totals.leaks);
      pill.closest(".leak-pill").classList.toggle("bad", totals.leaks > 0);
    }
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
   * Link each seller's own site in the fairness line, and keep the conformance results
   * for the consent cards' trust line.
   */
  async renderSellers() {
    try {
      const response = await fetch(new URL("../trust.json", import.meta.url));
      this.trust = response.ok ? await response.json() : {};
    } catch {
      this.trust = {};
    }
    const holder = document.querySelector("#seller-cards");
    if (!holder) {
      return;
    }
    holder.replaceChildren();
    Arbiter.KINDS.forEach((kind, index) => {
      if (index) {
        holder.append(document.createTextNode(", "));
      }
      holder.append(HuddleView.el("a", SELLERS[kind].name, "", { href: SELLERS[kind].site, target: "_blank", rel: "noopener" }));
    });
    holder.append(document.createTextNode("."));
  }
}

const view = new HuddleView();
if (typeof document !== "undefined") {
  // Keep the action bar in step with the agent: its words, and buttons off while it works.
  setInterval(() => {
    const busy = !!document.querySelector("[data-turn-active='true']");
    if (busy && !view.turnStarted) {
      view.turnStarted = Date.now();
      view.limited = 0;
    }
    if (!busy && view.turnStarted) {
      view.turnEnded(App.page);
    }
    if (!busy) {
      view.planning = false;
      view.turnStarted = null;
    }
    if (!busy && view.continueAt && Date.now() >= view.continueAt) {
      view.continueAt = null;
      view.watch.tries += 1;
      view.planning = true;
      HuddleView.send(view.continuePrompt);
    }
    view.renderFlow(App.page);
  }, 600);
  for (const item of document.querySelectorAll("#stepper [data-step]")) {
    item.querySelector("button").addEventListener("click", () => {
      view.viewing = item.dataset.step === view.reached(App.page) ? null : item.dataset.step;
      view.renderFlow(App.page);
    });
  }
  document.querySelector("#key-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    HuddleView.connect(document.querySelector("#quick-key").value.trim(), document.querySelector("#key-error"));
  });
  document.querySelector("#photo-input")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (file) {
      await HuddleView.keepPhoto(file);
      view.renderPostcard(App.page);
    }
  });
  document.querySelector("#photo-save")?.addEventListener("click", () => HuddleView.savePostcard());
  document.querySelector("#photo-clear")?.addEventListener("click", () => {
    localStorage.removeItem(HuddleView.PHOTO_KEY);
    view.renderPostcard(App.page);
  });
  try {
    if (sessionStorage.getItem("huddle-go-app")) {
      sessionStorage.removeItem("huddle-go-app");
      setTimeout(() => document.querySelector("#app")?.scrollIntoView(), 300);
    }
  } catch {
    // Storage is off: the page opens at the top.
  }
  window.addEventListener("huddle:ratelimit", (event) => {
    view.waiting = { host: event.detail.host, until: Date.now() + event.detail.seconds * 1000 };
    view.limited = (view.limited || 0) + 1;
  });
  // The refusal's reason is read after the runtime has already ended the turn, so draw
  // the screen again when it arrives; otherwise a refused key reads as "try again".
  window.addEventListener("huddle:provider-error", (event) => {
    view.providerError = event.detail;
    if (view.keyRefused(App.page)) {
      // A key that stopped working before any offer came back goes back to the key step.
      const { host, status, message } = event.detail;
      const note = document.querySelector("#key-error");
      note.textContent = `${HuddleView.providerName(host)} refused this key (${status}): ${message || "no reason given"}`;
      note.hidden = false;
      document.querySelector("#assistant-status").textContent = "Paste a key that works, and Huddle connects again.";
      view.viewing = null;
      view.planning = false;
    }
    view.render(App.page);
  });
  window.addEventListener("huddle:provider-ok", () => {
    if (view.providerError) {
      view.providerError = null;
      view.render(App.page);
    }
  });
  window.addEventListener("huddle:ratelimit-daily", () => {
    view.daily = true;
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
    history.replaceState(null, "", `${location.pathname}${location.search}#app`);
    document.querySelector("#app")?.scrollIntoView();
    status.textContent = done.ok ? `${done.name}'s sealed brief arrived${done.replaced ? " and replaced their earlier one" : ""}.` : done.reason;
  };
  App.ready.then(arrive);
  window.addEventListener("hashchange", () => App.ready.then(arrive));
}
export { view, HuddleView };
