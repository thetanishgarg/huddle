// The Huddle arbiter: plain, deterministic rules that decide a group deal.
//
// No AI model decides anything here. The model only carries seller offer codes to this
// code and tells the group what it decided. The arbiter reads each friend's private
// brief (dates, budget, must-haves) and each seller's offer code, and works out:
//   - what to ask each seller for, from the group's must-haves;
//   - whether every offer fits every friend's dates and budget;
//   - how the cost is split;
//   - when an offer is too dear, what to bid, and whether a counter-offer still fits;
//   - when a date cannot work, which dates every friend's window allows.
// Budgets never leave this module: results say only whether each friend fits.
import { Dates } from "./shared/dates.js";
import { OfferCode } from "./shared/offer-code.js";
import { rupees } from "./shared/money.js";

/**
 * Decides group trips from private briefs and seller offer codes.
 */
export class Arbiter {
  /** What a friend can ask for. The page offers these as checkboxes. */
  static NEEDS = {
    sea_view: "A sea-view room",
    no_bunks: "No shared bunk room",
    rides_scooter: "Wants to ride a scooter (has a licence)",
    prefers_ebike: "Prefers an e-bike of their own",
  };

  /** The sellers a trip needs, one of each kind, in the order requests go out. */
  static KINDS = ["ferry", "stay", "wheels"];

  /** The seller code for each kind. */
  static SELLER_OF_KIND = { ferry: "FERRY", stay: "DRIFT", wheels: "SPRITE" };

  /** Kinds whose sellers take bids. The ferry's fares are fixed. */
  static NEGOTIABLE = ["stay", "wheels"];

  /** The largest discount the arbiter will ask a seller for. */
  static MAX_ASK = 0.25;

  /** Extra discount asked beyond the bare need, to leave room for a counter-offer. */
  static MARGIN = 0.01;

  /** The ferry sailings the arbiter books: the first out and the last back. */
  static FERRY_TIMES = { out: "08:30", back: "16:00" };

  /** The longest trip, in nights. */
  static MAX_NIGHTS = 5;

  /**
   * Check a list of private briefs.
   *
   * :param briefs: [{id, name, earliest, latest, budget, needs}].
   * :return: A reason when the briefs cannot be used, or null.
   */
  static briefsProblem(briefs) {
    if (!Array.isArray(briefs) || briefs.length < 2 || briefs.length > 8) {
      return "A huddle needs 2 to 8 friends, each with a sealed brief.";
    }
    const ids = new Set();
    for (const brief of briefs) {
      if (!brief || typeof brief.id !== "string" || !brief.id || ids.has(brief.id)) {
        return "Each friend needs their own id.";
      }
      ids.add(brief.id);
      if (typeof brief.name !== "string" || !brief.name.trim()) {
        return "Each friend needs a name.";
      }
      if (!Dates.isIso(brief.earliest) || !Dates.isIso(brief.latest) || brief.latest < brief.earliest) {
        return `${brief.name}'s dates are not a valid window.`;
      }
      if (!Number.isInteger(brief.budget) || brief.budget < 0) {
        return `${brief.name}'s budget must be a whole number of rupees.`;
      }
      if (!Array.isArray(brief.needs) || brief.needs.some((need) => !Object.hasOwn(Arbiter.NEEDS, need))) {
        return `${brief.name}'s must-haves include one Huddle does not know.`;
      }
    }
    return null;
  }

  /**
   * Read a start date, which may be a date or "coming_friday" or "coming_saturday".
   *
   * :param value: The start the model passed.
   * :param today: Today's date.
   * :return: The date as "YYYY-MM-DD", or null when it cannot be read.
   */
  static startDate(value, today) {
    const friday = Dates.comingFriday(today);
    if (value === "coming_friday") {
      return friday;
    }
    if (value === "coming_saturday") {
      return Dates.addDays(friday, 1);
    }
    return Dates.isIso(value) ? value : null;
  }

  /**
   * The window every friend can travel in: the latest "earliest" to the earliest
   * "latest".
   *
   * :param briefs: The private briefs.
   * :return: {from, to}, or null when the windows do not overlap.
   */
  static commonWindow(briefs) {
    let from = briefs[0].earliest;
    let to = briefs[0].latest;
    for (const brief of briefs) {
      from = brief.earliest > from ? brief.earliest : from;
      to = brief.latest < to ? brief.latest : to;
    }
    return from <= to ? { from: from, to: to } : null;
  }

  /**
   * Other start dates with the same number of nights that every friend's dates allow,
   * leaving out dates already ruled out.
   *
   * :param briefs: The private briefs.
   * :param nights: Nights in the trip.
   * :param today: Today's date.
   * :param ruledOut: Start dates that already failed.
   * :return: Up to three start dates.
   */
  static otherStarts(briefs, nights, today, ruledOut = []) {
    const window = Arbiter.commonWindow(briefs);
    const starts = [];
    if (!window) {
      return starts;
    }
    let start = window.from > today ? window.from : Dates.addDays(today, 1);
    while (Dates.addDays(start, nights) <= window.to && starts.length < 3) {
      if (!ruledOut.includes(start)) {
        starts.push(start);
      }
      start = Dates.addDays(start, 1);
    }
    return starts;
  }

  /**
   * Work out what the group needs from each seller, from the must-haves.
   *
   * Rooms: four friends with no sea-view or no-bunks wish share the bunk room, the
   * cheapest way to sleep four. Otherwise friends pair up in twin rooms, with enough
   * sea-view twins for those who asked. Wheels: everyone who prefers an e-bike gets one;
   * everyone else pairs up on twin-seat scooters, with at least one scooter for each
   * friend who wants to ride.
   *
   * :param briefs: The private briefs.
   * :return: {rooms: {sea_view_twin, garden_twin, bunk_room}, vehicles: {twin_scooter, ebike}}.
   */
  static shoppingList(briefs) {
    const count = (need) => briefs.filter((brief) => brief.needs.includes(need)).length;
    const size = briefs.length;
    const rooms = { sea_view_twin: 0, garden_twin: 0, bunk_room: 0 };
    if (size === 4 && count("sea_view") === 0 && count("no_bunks") === 0) {
      rooms.bunk_room = 1;
    } else {
      const twins = Math.ceil(size / 2);
      rooms.sea_view_twin = Math.min(twins, Math.ceil(count("sea_view") / 2));
      rooms.garden_twin = twins - rooms.sea_view_twin;
    }
    const ebikes = count("prefers_ebike");
    const onScooters = size - ebikes;
    const riders = briefs.filter((brief) => brief.needs.includes("rides_scooter") && !brief.needs.includes("prefers_ebike")).length;
    const scooters = onScooters > 0 ? Math.max(Math.ceil(onScooters / 2), riders) : 0;
    return { rooms: rooms, vehicles: { twin_scooter: scooters, ebike: ebikes } };
  }

  /**
   * Describe a shopping list in plain words.
   *
   * :param list: The result of shoppingList().
   * :return: Text such as "1 sea-view twin and 1 garden twin; 2 scooters and 1 e-bike".
   */
  static describeList(list) {
    const parts = (items, names) => Object.entries(items).filter(([, count]) => count > 0).map(([id, count]) => `${count} ${names[id]}`).join(" and ");
    const rooms = parts(list.rooms, { sea_view_twin: "sea-view twin", garden_twin: "garden twin", bunk_room: "bunk room" });
    const wheels = parts(list.vehicles, { twin_scooter: "twin-seat scooter", ebike: "e-bike" });
    return [rooms, wheels].filter(Boolean).join("; ");
  }

  /**
   * Plan one round: check the dates against every friend's window, then write the exact
   * request for each seller.
   *
   * :param briefs: The private briefs.
   * :param trip: {start, nights}, where start may be "coming_friday" or "coming_saturday".
   * :param today: Today's date.
   * :return: {ok: true, trip, list, requests} or {ok: false, reason, suggestion?}.
   */
  static planRound(briefs, trip, today = Dates.today()) {
    const problem = Arbiter.briefsProblem(briefs);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const start = Arbiter.startDate(trip.start, today);
    if (!start) {
      return { ok: false, reason: "The start must be a date written as YYYY-MM-DD, or coming_friday, or coming_saturday." };
    }
    if (!Number.isInteger(trip.nights) || trip.nights < 1 || trip.nights > Arbiter.MAX_NIGHTS) {
      return { ok: false, reason: `A Huddle trip is 1 to ${Arbiter.MAX_NIGHTS} nights.` };
    }
    if (start <= today) {
      return { ok: false, reason: `The trip must start after today, ${Dates.label(today)}.` };
    }
    const end = Dates.addDays(start, trip.nights);
    const cannot = briefs.filter((brief) => start < brief.earliest || end > brief.latest);
    if (cannot.length) {
      const starts = Arbiter.otherStarts(briefs, trip.nights, today);
      return {
        ok: false,
        reason: `${cannot.length} of the ${briefs.length} friends can't travel ${Dates.short(start)} to ${Dates.short(end)}. Their sealed dates don't allow it.`,
        suggestion: starts.length
          ? `Every friend's dates allow ${trip.nights} nights starting ${starts.map(Dates.short).join(" or ")}.`
          : `No ${trip.nights}-night trip fits every friend's dates. Try fewer nights.`,
        suggestedStarts: starts,
      };
    }
    const list = Arbiter.shoppingList(briefs);
    return {
      ok: true,
      trip: { start: start, end: end, nights: trip.nights, startLabel: Dates.label(start), endLabel: Dates.label(end), people: briefs.length },
      list: list,
      listText: Arbiter.describeList(list),
      requests: Arbiter.quoteRequests(briefs.length, start, end, trip.nights, list),
    };
  }

  /**
   * Write the quote request each seller gets. Each is under 140 characters, names no
   * person and holds no budget.
   *
   * :param people: How many friends.
   * :param start: The first day.
   * :param end: The last day.
   * :param nights: Nights.
   * :param list: The shopping list.
   * :return: {ferry, stay, wheels} request texts.
   */
  static quoteRequests(people, start, end, nights, list) {
    const rooms = Object.entries(list.rooms).filter(([, count]) => count > 0).map(([id, count]) => `${count} ${id}`).join(", ");
    const vehicles = Object.entries(list.vehicles).filter(([, count]) => count > 0).map(([id, count]) => `${count} ${id}`).join(", ");
    const requests = {
      ferry: `Quote ${people} passengers, Port Amber to Lantern Isle ${start} ${Arbiter.FERRY_TIMES.out}, back ${end} ${Arbiter.FERRY_TIMES.back}. Reply with the offer code.`,
      stay: `Quote ${rooms} for ${people} guests, check-in ${start}, ${nights} nights. Reply with the offer code.`,
    };
    if (vehicles) {
      requests.wheels = `Quote ${vehicles} for ${nights} days from ${start}. Reply with the offer code.`;
    }
    return requests;
  }

  /**
   * The terms each seller's offer must have for this trip, to compare with its code.
   *
   * :param trip: The planned trip.
   * :param list: The shopping list.
   * :return: The expected terms by kind.
   */
  static expectedTerms(trip, list) {
    return {
      ferry: { outDate: trip.start, outTime: Arbiter.FERRY_TIMES.out, backDate: trip.end, backTime: Arbiter.FERRY_TIMES.back, passengers: trip.people },
      stay: { checkin: trip.start, nights: trip.nights, rooms: { SV: list.rooms.sea_view_twin, GT: list.rooms.garden_twin, BK: list.rooms.bunk_room } },
      wheels: { start: trip.start, days: trip.nights, vehicles: { S: list.vehicles.twin_scooter, E: list.vehicles.ebike } },
    };
  }

  /**
   * Read and check offer codes against the planned trip.
   *
   * :param codes: Offer codes as text.
   * :param trip: The planned trip.
   * :param list: The shopping list.
   * :return: {offers: {kind: decoded}, problems: [text]}.
   */
  static readOffers(codes, trip, list) {
    const expected = Arbiter.expectedTerms(trip, list);
    const offers = {};
    const problems = [];
    for (const code of codes) {
      const offer = OfferCode.decode(code);
      if (!offer.ok) {
        problems.push(offer.reason);
        continue;
      }
      if (JSON.stringify(offer.terms) !== JSON.stringify(expected[offer.kind])) {
        problems.push(`${offer.code} from ${offer.sellerName} is for different terms than this round asked for, so it was left out. Send ${offer.sellerName} this round's request again.`);
        continue;
      }
      offers[offer.kind] = offer;
    }
    return { offers: offers, problems: problems };
  }

  /**
   * Split each seller's total equally among the friends, one rupee at a time for any
   * remainder, in roster order.
   *
   * :param briefs: The private briefs, in roster order.
   * :param offers: The offers by kind.
   * :return: Shares by friend id, in rupees.
   */
  static split(briefs, offers) {
    const shares = {};
    for (const brief of briefs) {
      shares[brief.id] = 0;
    }
    for (const offer of Object.values(offers)) {
      const each = Math.floor(offer.total / briefs.length);
      let left = offer.total - each * briefs.length;
      for (const brief of briefs) {
        shares[brief.id] += each + (left > 0 ? 1 : 0);
        left -= 1;
      }
    }
    return shares;
  }

  /**
   * Settle a round: check every offer against every friend's dates and budget, and say
   * what happens next.
   *
   * :param briefs: The private briefs.
   * :param round: {trip, list, offers: {kind: decoded}, ruledOut: [start dates]}.
   * :param today: Today's date.
   * :return: The verdict: {status, summary, fits, shares?, bids?, requests?, ...}.
   *   status is "waiting" (offers missing), "unavailable" (a seller cannot supply),
   *   "over_budget" (bids to send), "no_deal" (no bid can make it fit) or "deal_ready".
   */
  static settle(briefs, round, today = Dates.today()) {
    const missing = Arbiter.KINDS.filter((kind) => Arbiter.needsKind(round.list, kind) && !round.offers[kind]);
    if (missing.length) {
      return {
        status: "waiting",
        summary: `Still waiting for an offer code from ${missing.map(Arbiter.sellerName).join(" and ")}.`,
        missing: missing.map(Arbiter.sellerName),
      };
    }
    const unavailable = Object.values(round.offers).filter((offer) => offer.status === "X");
    if (unavailable.length) {
      const ruledOut = [...(round.ruledOut || []), round.trip.start];
      const starts = Arbiter.otherStarts(briefs, round.trip.nights, today, ruledOut);
      return {
        status: "unavailable",
        summary: `${unavailable.map((offer) => offer.sellerName).join(" and ")} can't supply ${Dates.short(round.trip.start)} to ${Dates.short(round.trip.end)}, so there is no deal on these dates.`,
        suggestion: starts.length
          ? `Every friend's dates also allow ${round.trip.nights} nights starting ${starts.map(Dates.label).join(", or ")}.`
          : "No other start date fits every friend's dates for this many nights. Try fewer nights.",
        suggestedStarts: starts,
        ruledOut: ruledOut,
      };
    }
    const shares = Arbiter.split(briefs, round.offers);
    const over = briefs.filter((brief) => shares[brief.id] > brief.budget);
    const total = Object.values(round.offers).reduce((sum, offer) => sum + offer.total, 0);
    const fits = briefs.map((brief) => ({ id: brief.id, name: brief.name, fits: shares[brief.id] <= brief.budget }));
    if (!over.length) {
      return {
        status: "deal_ready",
        summary: `Deal ready: ${rupees(total)} for ${briefs.length} friends, ${Dates.short(round.trip.start)} to ${Dates.short(round.trip.end)}. It fits every friend's dates and budget.`,
        total: total,
        shares: briefs.map((brief) => ({ id: brief.id, name: brief.name, share: shares[brief.id] })),
        fits: fits,
        codes: Object.values(round.offers).map((offer) => offer.code),
      };
    }
    const bids = Arbiter.bids(briefs, round.offers);
    if (!bids) {
      return {
        status: "no_deal",
        summary: `These offers come to ${rupees(total)}, and no fair discount brings it within ${over.length === 1 ? "one friend's" : `${over.length} friends'`} budget.`,
        suggestion: round.trip.nights > 1 ? `Try ${round.trip.nights - 1} night(s) instead.` : "Try fewer people or another trip.",
        fits: fits,
      };
    }
    return {
      status: "over_budget",
      summary: `These offers come to ${rupees(total)}. That is over ${over.length === 1 ? "one friend's" : `${over.length} friends'`} budget, so Huddle will bid.`,
      fits: fits,
      bids: bids.list,
      requests: bids.requests,
    };
  }

  /**
   * Tell whether a shopping list needs a seller of one kind.
   *
   * :param list: The shopping list.
   * :param kind: "ferry", "stay" or "wheels".
   * :return: True when the trip needs that seller.
   */
  static needsKind(list, kind) {
    if (kind === "wheels") {
      return list.vehicles.twin_scooter + list.vehicles.ebike > 0;
    }
    return true;
  }

  /**
   * The seller's name for a kind.
   *
   * :param kind: "ferry", "stay" or "wheels".
   * :return: The name.
   */
  static sellerName(kind) {
    return OfferCode.SELLERS[Arbiter.SELLER_OF_KIND[kind]].name;
  }

  /**
   * Work out bids that make the deal fit everyone, if any can.
   *
   * The saving needed is what the total is over the tightest friend's limit times the
   * group size, since costs are split equally. It is asked of the sellers who take bids,
   * in proportion to their totals, plus a small margin. A seller whose current total is
   * a counter-offer is asked first: a bid between its earlier bid and its counter.
   *
   * :param briefs: The private briefs.
   * :param offers: The offers by kind.
   * :return: {list, requests}, or null when the saving would be over MAX_ASK.
   */
  static bids(briefs, offers) {
    const cap = Math.min(...briefs.map((brief) => brief.budget)) * briefs.length;
    const total = Object.values(offers).reduce((sum, offer) => sum + offer.total, 0);
    const needed = total - cap;
    const negotiable = Arbiter.NEGOTIABLE.filter((kind) => offers[kind]);
    const base = negotiable.reduce((sum, kind) => sum + offers[kind].total, 0);
    if (needed <= 0 || base === 0) {
      return null;
    }
    const share = needed / base + Arbiter.MARGIN;
    if (share > Arbiter.MAX_ASK) {
      return null;
    }
    const list = [];
    const requests = {};
    for (const kind of negotiable) {
      const offer = offers[kind];
      const bid = Math.floor((offer.total * (1 - share)) / 10) * 10;
      list.push({ seller: offer.sellerName, kind: kind, from: offer.total, bid: bid });
      requests[kind] = `Bid ₹${bid} for offer ${offer.code}. Reply with the new offer code.`;
    }
    return { list: list, requests: requests };
  }

  /**
   * Write the booking request for each seller in a locked deal.
   *
   * :param offers: The offers by kind.
   * :param reference: The Huddle deal reference.
   * :return: Requests by kind.
   */
  static bookingRequests(offers, reference) {
    const requests = {};
    for (const [kind, offer] of Object.entries(offers)) {
      requests[kind] = `Book offer ${offer.code} for our group (Huddle deal ${reference}).`;
    }
    return requests;
  }
}
