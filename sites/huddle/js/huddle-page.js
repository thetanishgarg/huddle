// Huddle's page script. It creates the one page object, App.page, which the page's own
// buttons and the assistant's actions (site-actions.js) both use.
//
// The friends' private briefs live in this page's vault: in memory and in this tab's
// sessionStorage, never in the page's text, never in what the assistant reads. Only the
// arbiter (js/arbiter.js) reads them, and it reports only whether each friend fits.
import { Arbiter } from "./arbiter.js";
import { Dates } from "./shared/dates.js";
import { OfferCode } from "./shared/offer-code.js";
import { rupees } from "./shared/money.js";
import { SealedBrief } from "./sealed-brief.js";

/**
 * The seller sites Huddle calls, with the partner tool the runtime gives each one.
 * scripts/build.mjs fills in the addresses for the deploy target.
 */
export const SELLERS = {
  ferry: { name: "Lantern Ferry Co.", what: "Ferry, Port Amber ⇄ Lantern Isle", site: "@@FERRY_BASE@@", network: "@@FERRY_NETWORK_URL@@", tool: "@@FERRY_TOOL@@", origin: "@@FERRY_ORIGIN@@", emoji: "⛴️" },
  stay: { name: "Driftwood Stays", what: "Guesthouse on Lantern Isle", site: "@@DRIFT_BASE@@", network: "@@DRIFT_NETWORK_URL@@", tool: "@@DRIFT_TOOL@@", origin: "@@DRIFT_ORIGIN@@", emoji: "🏡" },
  wheels: { name: "Sea Sprite Scooters", what: "Scooters and e-bikes at the pier", site: "@@SPRITE_BASE@@", network: "@@SPRITE_NETWORK_URL@@", tool: "@@SPRITE_TOOL@@", origin: "@@SPRITE_ORIGIN@@", emoji: "🛵" },
};

/**
 * The group, its private briefs, the negotiation rounds and the deal.
 */
export class HuddlePage {
  /** The tab's storage key for the vault. */
  static VAULT_KEY = "huddle-vault-v1";

  /** This browser's storage key for the organizer's own group: its key and sealed briefs. */
  static GROUP_KEY = "huddle-group-v1";

  /** Plain words for each offer status. */
  static STATUS_WORDS = { Q: "List price", A: "Bid accepted", C: "Counter-offer", X: "Can't supply" };

  /**
   * Make the page object with the sample group.
   */
  constructor() {
    this.version = 0;
    // "example": the sample group, briefs editable on this page. "own": a real group,
    // whose briefs arrive sealed from each friend's phone.
    this.mode = "example";
    this.own = null;
    this.vault = HuddlePage.loadVault() || HuddlePage.sampleGroup();
    this.resetRounds();
  }

  /**
   * Read the organizer's own group from this browser, if they started one, and open its
   * sealed briefs for the arbiter.
   *
   * :return: True when the page now shows the organizer's own group.
   */
  async restore() {
    const saved = HuddlePage.readGroup();
    if (!saved) {
      return false;
    }
    this.own = saved;
    if (saved.active) {
      await this.openOwn();
    }
    return this.mode === "own";
  }

  /**
   * The saved group, or null.
   *
   * :return: {group, sealed: [text], mine: text, active} or null.
   */
  static readGroup() {
    try {
      const saved = JSON.parse(globalThis.localStorage?.getItem(HuddlePage.GROUP_KEY) || "null");
      return saved?.group?.privateJwk && Array.isArray(saved.sealed) ? saved : null;
    } catch {
      return null;
    }
  }

  /**
   * Save the organizer's group in this browser: its key and the sealed briefs, never
   * an opened brief.
   */
  saveGroup() {
    try {
      globalThis.localStorage?.setItem(HuddlePage.GROUP_KEY, JSON.stringify(this.own));
    } catch {
      // A browser that blocks storage keeps the group for this visit only.
    }
  }

  /**
   * Open every sealed brief of the organizer's group into the vault, keeping the latest
   * brief for each name, and switch the page to that group.
   */
  async openOwn() {
    const byName = new Map();
    for (const sealed of [this.own.mine, ...this.own.sealed].filter(Boolean)) {
      try {
        const brief = await SealedBrief.open(this.own.group, sealed);
        const key = brief.name.toLowerCase();
        if (!byName.has(key) || byName.get(key).sealedAt <= brief.sealedAt) {
          byName.set(key, { ...brief, mine: sealed === this.own.mine });
        }
      } catch {
        // A damaged brief stays out of the vault.
      }
    }
    this.mode = "own";
    this.own.active = true;
    this.saveGroup();
    this.vault = [...byName.values()];
    this.resetRounds();
    this.render();
  }

  /**
   * Start the organizer's own group: a new key, and their own brief sealed to it.
   *
   * :param tripName: The trip's name for the invites.
   * :param myBrief: The organizer's own brief.
   * :return: {ok: true} or {ok: false, reason}.
   */
  async startOwnGroup(tripName, myBrief) {
    const problem = Arbiter.briefsProblem([{ ...myBrief, id: "me" }, { id: "x", name: "x", earliest: myBrief.earliest, latest: myBrief.latest, budget: 0, needs: [] }]);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const group = await SealedBrief.createGroup(tripName);
    this.own = { group: group, sealed: [], mine: await SealedBrief.seal(group, myBrief), active: true };
    this.saveGroup();
    await this.openOwn();
    return { ok: true };
  }

  /**
   * Reseal the organizer's own brief, after they change it.
   *
   * :param myBrief: The organizer's brief.
   * :return: {ok: true} or {ok: false, reason}.
   */
  async resealMine(myBrief) {
    const others = this.vault.filter((brief) => !brief.mine);
    const problem = Arbiter.briefsProblem([{ ...myBrief, id: "me" }, ...(others.length ? others : [{ id: "x", name: "x", earliest: myBrief.earliest, latest: myBrief.latest, budget: 0, needs: [] }])]);
    if (problem) {
      return { ok: false, reason: problem };
    }
    this.own.mine = await SealedBrief.seal(this.own.group, myBrief);
    this.saveGroup();
    await this.openOwn();
    return { ok: true };
  }

  /**
   * Add a friend's sealed brief, from the link they sent back or pasted text.
   *
   * :param text: The link or the sealed text.
   * :return: {ok: true, name} or {ok: false, reason}.
   */
  async addSealed(text) {
    const sealed = SealedBrief.find(text);
    if (!sealed) {
      return { ok: false, reason: "That doesn't hold a sealed Huddle brief. Paste the whole link your friend sent." };
    }
    if (!this.own) {
      return { ok: false, reason: "This browser hasn't started a Huddle, so it can't open that brief. Open it in the browser where you made the invite." };
    }
    let brief;
    try {
      brief = await SealedBrief.open(this.own.group, sealed);
    } catch (error) {
      return { ok: false, reason: error.message };
    }
    const problem = Arbiter.briefsProblem([{ ...brief, id: "a" }, { ...brief, id: "b" }]);
    if (problem) {
      return { ok: false, reason: problem };
    }
    if (!this.own.sealed.includes(sealed)) {
      this.own.sealed.push(sealed);
    }
    const replaced = this.vault.some((each) => each.name.toLowerCase() === brief.name.toLowerCase());
    if (!replaced && this.vault.length >= 8) {
      return { ok: false, reason: "A huddle holds up to 8 friends." };
    }
    await this.openOwn();
    return { ok: true, name: brief.name, replaced: replaced };
  }

  /**
   * Take a friend's brief out of the organizer's group.
   *
   * :param id: The friend's id.
   */
  async removeOwnFriend(id) {
    const keep = [];
    for (const sealed of this.own.sealed) {
      try {
        const brief = await SealedBrief.open(this.own.group, sealed);
        const target = this.vault.find((each) => each.id === id);
        if (!target || brief.name.toLowerCase() !== target.name.toLowerCase()) {
          keep.push(sealed);
        }
      } catch {
        // A damaged brief goes too.
      }
    }
    this.own.sealed = keep;
    this.saveGroup();
    await this.openOwn();
  }

  /**
   * Switch to the sample group, keeping the organizer's own group saved.
   */
  useExample() {
    this.mode = "example";
    if (this.own) {
      this.own.active = false;
      this.saveGroup();
    }
    this.vault = HuddlePage.loadVault() || HuddlePage.sampleGroup();
    this.resetRounds();
    this.render();
  }

  /**
   * Delete the organizer's own group from this browser.
   */
  forgetOwnGroup() {
    try {
      globalThis.localStorage?.removeItem(HuddlePage.GROUP_KEY);
    } catch {
      // Nothing was saved.
    }
    this.own = null;
    this.useExample();
  }

  /**
   * The invite link for the organizer's group.
   *
   * :param base: Huddle's address.
   * :return: The link, or "".
   */
  inviteLink(base) {
    return this.own ? SealedBrief.inviteLink(base, this.own.group) : "";
  }

  /**
   * The demo's sample group: four friends free from the coming Friday to the Monday
   * after, each with their own budget and must-have.
   *
   * :param today: Today's date.
   * :return: The private briefs.
   */
  static sampleGroup(today = Dates.today()) {
    const friday = Dates.comingFriday(today);
    const monday = Dates.addDays(friday, 3);
    return [
      { id: "asha", name: "Asha", earliest: friday, latest: monday, budget: 7500, needs: ["sea_view"] },
      { id: "kabir", name: "Kabir", earliest: friday, latest: monday, budget: 6000, needs: ["prefers_ebike"] },
      { id: "meera", name: "Meera", earliest: friday, latest: monday, budget: 6800, needs: ["no_bunks"] },
      { id: "rohan", name: "Rohan", earliest: friday, latest: monday, budget: 9000, needs: ["rides_scooter"] },
    ];
  }

  /**
   * Read the vault from this tab's sessionStorage.
   *
   * :return: The briefs, or null when there are none or they cannot be used.
   */
  static loadVault() {
    try {
      const saved = JSON.parse(globalThis.sessionStorage?.getItem(HuddlePage.VAULT_KEY) || "null");
      return saved && !Arbiter.briefsProblem(saved) ? saved : null;
    } catch {
      return null;
    }
  }

  /**
   * Save the vault in this tab's sessionStorage.
   */
  saveVault() {
    try {
      globalThis.sessionStorage?.setItem(HuddlePage.VAULT_KEY, JSON.stringify(this.vault));
    } catch {
      // A tab that blocks storage keeps the vault in memory only.
    }
  }

  /**
   * Forget every round and the deal, as when the group changes.
   */
  resetRounds() {
    this.rounds = [];
    this.deal = null;
    this.ruledOut = [];
    this.next = { step: "Pick dates", say: "Ask the group when they want to go, then call website_plan_round." };
    this.version += 1;
  }

  /**
   * The current round, or null.
   *
   * :return: The last round.
   */
  current() {
    return this.rounds[this.rounds.length - 1] || null;
  }

  /**
   * The seller tool and request for each kind, for the assistant to send.
   *
   * :param requests: Request texts by kind.
   * :return: [{tool, seller, request}] in the order kinds are listed.
   */
  static toolRequests(requests) {
    return Arbiter.KINDS.filter((kind) => requests[kind]).map((kind) => ({ tool: SELLERS[kind].tool, seller: SELLERS[kind].name, request: requests[kind] }));
  }

  /**
   * The state the assistant reads. It names the friends and says who has sealed a
   * brief, but holds no dates, budgets or must-haves.
   *
   * :return: Plain data.
   */
  getState() {
    const today = Dates.today();
    const friday = Dates.comingFriday(today);
    const round = this.current();
    return {
      today: today,
      todayLabel: Dates.label(today),
      comingWeekend: {
        friday: `${friday} (${Dates.label(friday)})`,
        saturday: `${Dates.addDays(friday, 1)} (${Dates.label(Dates.addDays(friday, 1))})`,
        sunday: `${Dates.addDays(friday, 2)} (${Dates.label(Dates.addDays(friday, 2))})`,
        monday: `${Dates.addDays(friday, 3)} (${Dates.label(Dates.addDays(friday, 3))})`,
      },
      destination: "Lantern Isle, by ferry from Port Amber",
      group: this.mode === "own" ? `${this.own.group.tripName}: the visitor's own group, briefs sealed on each friend's phone` : "the example group",
      friends: this.vault.map((brief) => ({ name: brief.name, briefSealed: true })),
      privateBriefs: "Sealed in this page's vault. Only the arbiter reads them. Never ask for anyone's budget, dates or must-haves.",
      sellers: Arbiter.KINDS.map((kind) => ({ kind: kind, name: SELLERS[kind].name, tool: SELLERS[kind].tool, site: SELLERS[kind].site })),
      version: this.version,
      round: round ? HuddlePage.publicRound(round, this.rounds.length) : null,
      deal: this.deal ? { reference: this.deal.reference, status: "locked", bookings: this.deal.bookings } : null,
      next: this.next,
    };
  }

  /**
   * A round as the assistant and the board may see it: no budgets.
   *
   * :param round: The round.
   * :param number: Its number.
   * :return: Plain data.
   */
  static publicRound(round, number) {
    return {
      number: number,
      trip: round.trip,
      shoppingList: round.listText,
      offers: Object.fromEntries(Object.entries(round.offers).map(([kind, offer]) => [kind, { seller: offer.sellerName, code: offer.code, status: HuddlePage.STATUS_WORDS[offer.status], total: `${rupees(offer.total)}` }])),
      verdict: round.verdict ? { status: round.verdict.status, summary: round.verdict.summary, suggestion: round.verdict.suggestion || null, fits: round.verdict.fits || null } : null,
    };
  }

  /**
   * Start a round on some dates: check them against every friend's window and write the
   * request each seller gets.
   *
   * :param args: {start_date, nights}.
   * :return: The plan with each seller's tool and request, or {ok: false, reason, suggestion}.
   */
  planRound(args) {
    if (this.vault.length < 2) {
      return { ok: false, reason: `Only ${this.vault.length} sealed brief has arrived. A huddle needs at least 2 friends.`, suggestion: "Ask the group to open the invite link and send back their sealed brief." };
    }
    const plan = Arbiter.planRound(this.vault, { start: args.start_date, nights: args.nights });
    if (!plan.ok) {
      return plan;
    }
    if (this.deal) {
      return { ok: false, reason: `The group already locked deal ${this.deal.reference}. Reset the board on the page to plan another trip.` };
    }
    this.rounds.push({ trip: plan.trip, list: plan.list, listText: plan.listText, requests: plan.requests, offers: {}, verdict: null, bids: 0 });
    this.next = { step: "Ask the sellers", requests: HuddlePage.toolRequests(plan.requests), then: "Call website_settle_trip with every offer code they return." };
    this.version += 1;
    this.render();
    return {
      ok: true,
      round: this.rounds.length,
      trip: plan.trip,
      shoppingList: plan.listText,
      requests: HuddlePage.toolRequests(plan.requests),
      next: "In one reply, call every tool in requests with its request text, unchanged. Then call website_settle_trip with every offer code they return.",
    };
  }

  /**
   * Keep each seller's offer code the moment it appears in a tool result sent to a
   * model, before the planner settles. A round that runs out of time then keeps the
   * answers that arrived, and asking again goes only to the sellers still missing.
   *
   * :param text: Tool result text from a model request.
   * :return: The kinds of seller whose offer changed.
   */
  noteOffers(text) {
    const round = this.current();
    if (!round || this.deal || (round.verdict && round.verdict.status !== "waiting" && round.verdict.status !== "over_budget")) {
      return [];
    }
    const codes = OfferCode.findAll(text);
    if (!codes.length) {
      return [];
    }
    const read = Arbiter.readOffers(codes, round.trip, round.list);
    const changed = [];
    round.was = round.was || {};
    for (const [kind, offer] of Object.entries(read.offers)) {
      const earlier = round.offers[kind];
      if (earlier?.code === offer.code) {
        continue;
      }
      // Under a bid, only the sellers that got a bid send new codes.
      if (round.verdict?.status === "over_budget" && !(round.verdict.bids || []).some((bid) => bid.kind === kind)) {
        continue;
      }
      if (earlier) {
        round.was[kind] = round.was[kind] || earlier.total;
      }
      round.offers[kind] = offer;
      changed.push(kind);
    }
    if (changed.length) {
      const missing = Object.keys(round.requests).filter((kind) => !round.offers[kind]);
      if (!round.verdict) {
        this.next = missing.length
          ? { step: "Ask the sellers that haven't answered", requests: HuddlePage.toolRequests(Object.fromEntries(missing.map((kind) => [kind, round.requests[kind]]))), then: `Then call website_settle_trip with offer_codes ${JSON.stringify(Object.values(round.offers).map((each) => each.code))} and the new codes.` }
          : { step: "Settle the round", then: `Call website_settle_trip with offer_codes ${JSON.stringify(Object.values(round.offers).map((each) => each.code))}.` };
      }
      this.version += 1;
      this.render();
    }
    return changed;
  }

  /**
   * Record seller offer codes in the current round and let the arbiter settle it.
   *
   * :param args: {offer_codes}.
   * :return: The verdict, with the next requests when the arbiter wants another round.
   */
  settle(args) {
    const round = this.current();
    if (!round) {
      return { ok: false, reason: "No round has started. Call website_plan_round with the dates first." };
    }
    if (this.deal) {
      return { ok: false, reason: `The group already locked deal ${this.deal.reference}.` };
    }
    const codes = args.offer_codes.flatMap((text) => {
      const found = OfferCode.findAll(text);
      return found.length ? found : [text];
    });
    const read = Arbiter.readOffers(codes, round.trip, round.list);
    round.was = round.was || {};
    for (const [kind, offer] of Object.entries(read.offers)) {
      const earlier = round.offers[kind];
      if (earlier && earlier.code !== offer.code) {
        round.was[kind] = earlier.total;
      }
    }
    Object.assign(round.offers, read.offers);
    const verdict = Arbiter.settle(this.vault, { ...round, ruledOut: this.ruledOut });
    round.verdict = verdict;
    if (verdict.status === "unavailable") {
      this.ruledOut = verdict.ruledOut;
    }
    this.version += 1;
    this.render();
    const result = {
      ok: true,
      round: this.rounds.length,
      status: verdict.status,
      summary: verdict.summary,
      fits: verdict.fits ? verdict.fits.map((friend) => `${friend.name}: ${friend.fits ? "fits" : "over their limit"}`) : undefined,
      problems: read.problems.length ? read.problems : undefined,
    };
    if (verdict.status === "unavailable" || verdict.status === "no_deal") {
      result.suggestion = verdict.suggestion;
      result.next = verdict.suggestedStarts?.length
        ? `Tell the group and ask whether to try ${Dates.label(verdict.suggestedStarts[0])}. If they agree, call website_plan_round with start_date ${verdict.suggestedStarts[0]}.`
        : "Tell the group, and ask what to change.";
    }
    if (verdict.status === "over_budget") {
      round.bids += 1;
      result.bids = verdict.bids.map((bid) => `${bid.seller}: bid ${rupees(bid.bid)} (was ${rupees(bid.from)})`);
      result.requests = HuddlePage.toolRequests(verdict.requests);
      result.next = "Tell the group the bids and ask whether to send them. If they agree, call every tool in requests with its request text, unchanged, in one reply, then call website_settle_trip with the new offer codes.";
    }
    if (verdict.status === "waiting") {
      result.next = "Ask the missing sellers again with this round's requests from website_get_huddle_state, then settle again.";
      result.requests = HuddlePage.toolRequests(Object.fromEntries(Object.entries(round.requests).filter(([kind]) => !round.offers[kind])));
    }
    if (verdict.status === "deal_ready") {
      result.total = `${rupees(verdict.total)}`;
      result.shares = verdict.shares.map((share) => `${share.name}: ${rupees(share.share)}`);
      result.next = "Show the deal and each friend's share. If the group wants it, call website_lock_trip: each friend approves their share in the dialog.";
    }
    this.next = HuddlePage.nextStep(verdict, result, round.trip.nights);
    return result;
  }

  /**
   * What the group can do next after a verdict, for website_get_huddle_state, so a later
   * message can carry on without the earlier tool results.
   *
   * :param verdict: The arbiter's verdict.
   * :param result: The settle result.
   * :param nights: The round's nights.
   * :return: The next step.
   */
  static nextStep(verdict, result, nights) {
    if (verdict.status === "unavailable" || verdict.status === "no_deal") {
      return verdict.suggestedStarts?.length
        ? { step: "Try other dates", say: verdict.suggestion, plan_round: { start_date: verdict.suggestedStarts[0], nights: nights } }
        : { step: "Change the plan", say: verdict.suggestion };
    }
    if (verdict.status === "over_budget") {
      return { step: "Send the bids", bids: result.bids, requests: result.requests, then: "Call website_settle_trip with the new offer codes." };
    }
    if (verdict.status === "waiting") {
      return { step: "Ask the missing sellers", requests: result.requests, then: "Call website_settle_trip with the new offer codes." };
    }
    if (verdict.status === "deal_ready") {
      return { step: "Lock the deal", say: "If the group wants this deal, call website_lock_trip." };
    }
    return { step: "Pick dates" };
  }

  /**
   * Check that the current round has a deal ready to lock, without changing anything.
   *
   * :return: {ok: true, round, verdict} or {ok: false, reason}.
   */
  checkLock() {
    if (this.deal) {
      return { ok: false, reason: `The group already locked deal ${this.deal.reference}.` };
    }
    const round = this.current();
    if (!round || !round.verdict || round.verdict.status !== "deal_ready") {
      return { ok: false, reason: "There is no deal ready to lock. Settle a round first: the arbiter must say the deal fits every friend." };
    }
    return { ok: true, round: round, verdict: round.verdict };
  }

  /**
   * Lock the deal the arbiter found, after every friend has approved their share.
   *
   * :return: {ok, reference, total, shares, requests} or {ok: false, reason}.
   */
  lockTrip() {
    const check = this.checkLock();
    if (!check.ok) {
      return check;
    }
    const reference = `HUD-${OfferCode.check(check.verdict.codes.join("|"))}`;
    const requests = Arbiter.bookingRequests(check.round.offers, reference);
    this.deal = {
      reference: reference,
      total: check.verdict.total,
      shares: check.verdict.shares,
      codes: check.verdict.codes,
      trip: check.round.trip,
      bookings: HuddlePage.toolRequests(requests),
    };
    this.next = { step: "Book with each seller", requests: this.deal.bookings, then: "Report each booking reference." };
    this.version += 1;
    this.render();
    return {
      ok: true,
      reference: reference,
      total: `${rupees(check.verdict.total)}`,
      shares: check.verdict.shares.map((share) => `${share.name}: ${rupees(share.share)}`),
      requests: this.deal.bookings,
      next: "Tell the group the deal is locked. Booking happens on each seller's own site: when the group asks to book, call every tool in requests with its request text, unchanged, in one reply. Each seller opens a window where the visitor types their own details.",
    };
  }

  /**
   * Replace the group's briefs, from the page's own form. Clears the board.
   *
   * :param briefs: The new private briefs.
   * :return: {ok: true} or {ok: false, reason}.
   */
  setBriefs(briefs) {
    if (this.mode === "own") {
      return { ok: false, reason: "Your own group's briefs arrive sealed from each friend's phone." };
    }
    const problem = Arbiter.briefsProblem(briefs);
    if (problem) {
      return { ok: false, reason: problem };
    }
    this.vault = structuredClone(briefs);
    this.saveVault();
    this.resetRounds();
    this.render();
    return { ok: true };
  }

  /**
   * Draw the group, the board and the deal. Set by the page's view module; a no-op in
   * Node tests.
   */
  render() {
    this.view?.render(this);
  }
}

export const App = { page: new HuddlePage() };
App.ready = typeof document !== "undefined" ? App.page.restore().catch(() => false) : Promise.resolve(false);
