// Driftwood Stays' own business rules: rooms, nightly prices, availability, bids and
// bookings. The page, its assistant, the action bridge and the booking window all use
// this one module, so every way in follows the same rules. It never touches the page.
import { Dates } from "./shared/dates.js";
import { OfferCode } from "./shared/offer-code.js";
import { Negotiation } from "./shared/negotiation.js";
import { rupees } from "./shared/money.js";

/**
 * A small guesthouse on Lantern Isle.
 */
export class StayRules {
  /** The seller's code in offer codes. */
  static ID = "DRIFT";

  /** The business name. */
  static NAME = "Driftwood Stays";

  /** The rooms. code is the room's code in offer codes. */
  static ROOMS = [
    { id: "sea_view_twin", code: "SV", name: "Sea-view Twin", sleeps: 2, units: 2, nightly: 4200, about: "Two single beds, a balcony over Lantern Bay." },
    { id: "garden_twin", code: "GT", name: "Garden Twin", sleeps: 2, units: 3, nightly: 3200, about: "Two single beds, opens onto the garden." },
    { id: "bunk_room", code: "BK", name: "Bunk Room", sleeps: 4, units: 1, nightly: 4800, about: "Four bunk beds in one shared room." },
  ];

  /** Friday and Saturday nights cost this much more. */
  static WEEKEND_UPLIFT = 0.15;

  /** The longest stay, in nights. */
  static MAX_NIGHTS = 7;

  /** How far ahead the guesthouse takes bookings, in days. */
  static BOOKING_WINDOW = 120;

  /** Terms that apply to every booking. */
  static TERMS = [
    "Check-in from 2 pm, check-out by 11 am.",
    "A stay that includes a Saturday night is at least 2 nights.",
    "Free cancellation up to 3 days before check-in.",
    "Breakfast is ₹250 per guest per day, paid at the house.",
  ];

  /** What the quote action is for, for its description. */
  static QUOTE_HELP = "Price a stay at Driftwood Stays: check-in date, nights and how many of each room, and give its offer code.";

  /** The quote action's input. */
  static QUOTE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["checkin", "nights"],
    properties: {
      checkin: { type: "string", minLength: 10, maxLength: 10, description: "Check-in date, as YYYY-MM-DD." },
      nights: { type: "integer", minimum: 1, maximum: 30, description: "Nights in the stay." },
      sea_view_twin: { type: "integer", minimum: 0, maximum: 10, description: "How many Sea-view Twin rooms (2 guests each)." },
      garden_twin: { type: "integer", minimum: 0, maximum: 10, description: "How many Garden Twin rooms (2 guests each)." },
      bunk_room: { type: "integer", minimum: 0, maximum: 10, description: "How many Bunk Rooms (4 guests each, shared)." },
    },
  };

  /**
   * Turn the quote action's arguments into a request for quote().
   *
   * :param args: The action's arguments.
   * :return: The request.
   */
  static fromArgs(args) {
    return {
      checkin: args.checkin,
      nights: args.nights,
      rooms: { sea_view_twin: args.sea_view_twin || 0, garden_twin: args.garden_twin || 0, bunk_room: args.bunk_room || 0 },
    };
  }

  /**
   * The share of the list price Driftwood will give up for a group, by stay length.
   * This is the seller's private floor. It is used here to answer a bid and never put
   * in any reply.
   *
   * :param nights: Nights in the stay.
   * :param rooms: Rooms in the stay.
   * :return: The largest discount Driftwood accepts, such as 0.1.
   */
  static maxDiscount(nights, rooms) {
    if (rooms < 2) {
      return nights >= 3 ? 0.05 : 0;
    }
    return nights >= 3 ? 0.15 : 0.1;
  }

  /**
   * The price of one room on one night.
   *
   * :param room: The room from ROOMS.
   * :param iso: The night's date (the evening it starts).
   * :return: The price in rupees.
   */
  static nightPrice(room, iso) {
    const day = Dates.weekday(iso);
    const weekend = day === 5 || day === 6;
    return weekend ? Math.round(room.nightly * (1 + StayRules.WEEKEND_UPLIFT)) : room.nightly;
  }

  /**
   * Rooms of one kind left on one night, after this browser's bookings.
   *
   * :param room: The room from ROOMS.
   * :param iso: The night's date.
   * :param ledger: This site's ledger.
   * :return: Rooms left.
   */
  static roomsLeft(room, iso, ledger) {
    let taken = 0;
    for (const booking of ledger.all()) {
      const terms = booking.terms;
      const nights = Dates.daysBetween(terms.checkin, iso);
      if (nights >= 0 && nights < terms.nights) {
        taken += terms.rooms[room.code] || 0;
      }
    }
    return Math.max(0, room.units - taken);
  }

  /**
   * The public facts about the guesthouse, for the page and for other sites.
   *
   * :param ledger: This site's ledger.
   * :return: Plain data.
   */
  static facts(ledger) {
    const today = Dates.today();
    return {
      seller: StayRules.NAME,
      today: today,
      todayLabel: Dates.label(today),
      where: "Lantern Isle, a 6-minute walk from the ferry pier",
      rooms: StayRules.ROOMS.map((room) => ({
        id: room.id,
        name: room.name,
        sleeps: room.sleeps,
        about: room.about,
        perNight: `${rupees(room.nightly)}`,
        fridayOrSaturdayNight: `${rupees(StayRules.nightPrice(room, Dates.nextWeekday(today, 6)))}`,
        roomsInHouse: room.units,
      })),
      bookableUntil: Dates.addDays(today, StayRules.BOOKING_WINDOW),
      maxNights: StayRules.MAX_NIGHTS,
      bids: "Groups booking two or more rooms may make an offer for the whole stay. We answer every bid at once: we accept it or make a counter-offer.",
      terms: StayRules.TERMS,
    };
  }

  /**
   * Price a stay and give its offer code. With a bid, answer the bid.
   *
   * :param args: {checkin, nights, rooms: {sea_view_twin, garden_twin, bunk_room}, bidTotal?}.
   * :param ledger: This site's ledger.
   * :return: The offer, or {ok: false, reason, field} for a request the site refuses.
   *   When the rooms are not free, the result is ok true with an "X" code and the reason.
   */
  static quote(args, ledger) {
    const today = Dates.today();
    const problem = StayRules.requestProblem(args, today);
    if (problem) {
      return { ok: false, ...problem };
    }
    const counts = {};
    let roomCount = 0;
    let guests = 0;
    for (const room of StayRules.ROOMS) {
      counts[room.code] = args.rooms[room.id] || 0;
      roomCount += counts[room.code];
      guests += counts[room.code] * room.sleeps;
    }
    const terms = [Dates.compact(args.checkin), `${args.nights}N`, OfferCode.writeItems(counts, OfferCode.ROOM_CODES)];
    const lines = [];
    let listTotal = 0;
    for (const room of StayRules.ROOMS) {
      const count = counts[room.code];
      if (!count) {
        continue;
      }
      let roomTotal = 0;
      for (let night = 0; night < args.nights; night += 1) {
        const iso = Dates.addDays(args.checkin, night);
        if (StayRules.roomsLeft(room, iso, ledger) < count) {
          return {
            ok: true,
            available: false,
            offerCode: OfferCode.encode({ seller: StayRules.ID, terms: terms, status: "X", total: 0 }),
            reason: `Only ${StayRules.roomsLeft(room, iso, ledger)} ${room.name} room(s) are free on the night of ${Dates.label(iso)}.`,
          };
        }
        roomTotal += StayRules.nightPrice(room, iso);
      }
      listTotal += roomTotal * count;
      lines.push(`${count} × ${room.name} for ${args.nights} nights: ${rupees(roomTotal)} each`);
    }
    const floor = Math.ceil(listTotal * (1 - StayRules.maxDiscount(args.nights, roomCount)));
    const decision = Negotiation.decide(listTotal, floor, args.bidTotal ?? null);
    return {
      ok: true,
      available: true,
      offerCode: OfferCode.encode({ seller: StayRules.ID, terms: terms, status: decision.status, total: decision.total }),
      total: `${rupees(decision.total)}`,
      totalRupees: decision.total,
      listTotal: `${rupees(listTotal)}`,
      decision: decision.note,
      checkin: Dates.label(args.checkin),
      checkout: Dates.label(Dates.addDays(args.checkin, args.nights)),
      sleeps: guests,
      lines: lines,
      terms: StayRules.TERMS,
    };
  }

  /**
   * Find the first problem with a request, before anything is priced.
   *
   * :param args: The request.
   * :param today: Today's date.
   * :return: {reason, field}, or null when the request can be priced.
   */
  static requestProblem(args, today) {
    if (!Dates.isIso(args.checkin)) {
      return { reason: "The check-in date must be a date written as YYYY-MM-DD.", field: "checkin" };
    }
    if (args.checkin <= today) {
      return { reason: `We take bookings from tomorrow, ${Dates.label(Dates.addDays(today, 1))}.`, field: "checkin" };
    }
    if (Dates.daysBetween(today, args.checkin) > StayRules.BOOKING_WINDOW) {
      return { reason: `We take bookings up to ${StayRules.BOOKING_WINDOW} days ahead.`, field: "checkin" };
    }
    if (!Number.isInteger(args.nights) || args.nights < 1 || args.nights > StayRules.MAX_NIGHTS) {
      return { reason: `A stay is 1 to ${StayRules.MAX_NIGHTS} nights.`, field: "nights" };
    }
    let includesSaturday = false;
    for (let night = 0; night < args.nights; night += 1) {
      if (Dates.weekday(Dates.addDays(args.checkin, night)) === 6) {
        includesSaturday = true;
      }
    }
    if (includesSaturday && args.nights < 2) {
      return { reason: "A stay that includes a Saturday night is at least 2 nights.", field: "nights" };
    }
    const rooms = args.rooms || {};
    let total = 0;
    for (const room of StayRules.ROOMS) {
      const count = rooms[room.id] || 0;
      if (!Number.isInteger(count) || count < 0 || count > room.units) {
        return { reason: `We have ${room.units} ${room.name} room(s).`, field: "rooms" };
      }
      total += count;
    }
    if (total === 0) {
      return { reason: "Choose at least one room.", field: "rooms" };
    }
    if (args.bidTotal !== undefined && (!Number.isInteger(args.bidTotal) || args.bidTotal < 0)) {
      return { reason: "A bid is a whole number of rupees.", field: "bidTotal" };
    }
    return null;
  }

  /**
   * Read a stay request back from an offer code, so a bid can name the code alone.
   *
   * :param offer: The decoded offer.
   * :return: The request's checkin, nights and rooms.
   */
  static requestOf(offer) {
    const rooms = {};
    for (const room of StayRules.ROOMS) {
      rooms[room.id] = offer.terms.rooms[room.code] || 0;
    }
    return { checkin: offer.terms.checkin, nights: offer.terms.nights, rooms: rooms };
  }

  /**
   * Check an offer code before booking it: it must be this seller's, its rooms must
   * still be free, and its price must still be one Driftwood offers.
   *
   * :param code: The offer code.
   * :param ledger: This site's ledger.
   * :return: {ok: true, offer, lines} or {ok: false, reason}.
   */
  static checkBooking(code, ledger) {
    const offer = OfferCode.decode(code);
    if (!offer.ok) {
      return offer;
    }
    if (offer.seller !== StayRules.ID) {
      return { ok: false, reason: `That code is from ${offer.sellerName}, not ${StayRules.NAME}.` };
    }
    if (offer.status === "X") {
      return { ok: false, reason: "That code records that the rooms were not free, so there is nothing to book." };
    }
    if (ledger.findByCode(offer.code)) {
      return { ok: false, reason: `That offer is already booked, as ${ledger.findByCode(offer.code).reference}.` };
    }
    const request = StayRules.requestOf(offer);
    // A list-price code is priced again; an accepted bid or counter is answered again
    // as a bid at its own total, which must still be accepted.
    const again = StayRules.quote(offer.status === "Q" ? request : { ...request, bidTotal: offer.total }, ledger);
    if (!again.ok) {
      return { ok: false, reason: again.reason };
    }
    if (!again.available) {
      return { ok: false, reason: `That offer can no longer be booked: ${again.reason}` };
    }
    if (again.totalRupees !== offer.total) {
      return { ok: false, reason: `That price is no longer offered. Ask for a new offer code.` };
    }
    return {
      ok: true,
      offer: offer,
      lines: [
        ...again.lines,
        `Check-in ${again.checkin}, check-out ${again.checkout}`,
        `Total: ${rupees(offer.total)}${offer.status === "Q" ? "" : ` (agreed offer; list price ${again.listTotal})`}`,
        StayRules.TERMS[2],
      ],
    };
  }

  /**
   * The booking rules for the visitor's own details.
   *
   * :param details: {name, email}.
   * :return: Errors by field name, empty when the details pass.
   */
  static detailErrors(details) {
    const errors = {};
    if (String(details.name || "").trim().length < 2) {
      errors.name = "Enter the name the booking is under.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(details.email || "").trim())) {
      errors.email = "Enter an email address for the confirmation, such as name@example.com.";
    }
    return errors;
  }

  /**
   * Book an offer code for the visitor.
   *
   * :param code: The offer code.
   * :param details: {name, email}.
   * :param ledger: This site's ledger.
   * :return: {ok: true, reference, summary} or {ok: false, reason}.
   */
  static book(code, details, ledger) {
    const check = StayRules.checkBooking(code, ledger);
    if (!check.ok) {
      return check;
    }
    const errors = StayRules.detailErrors(details);
    if (Object.keys(errors).length) {
      return { ok: false, reason: Object.values(errors).join(" "), errors: errors };
    }
    const booking = ledger.add("DS", check.offer, details);
    const terms = check.offer.terms;
    const rooms = StayRules.ROOMS.filter((room) => terms.rooms[room.code]).map((room) => `${terms.rooms[room.code]} × ${room.name}`).join(", ");
    return {
      ok: true,
      reference: booking.reference,
      summary: `${rooms}, ${terms.nights} nights from ${Dates.short(terms.checkin)}, ${rupees(check.offer.total)}.`,
    };
  }
}
