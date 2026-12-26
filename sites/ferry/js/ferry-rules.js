// Lantern Ferry Co.'s own business rules: sailings, fares, seats and bookings.
// The page, its assistant, the action bridge and the booking window all use this one
// module, so every way in follows the same rules. It never touches the page.
import { Dates } from "./shared/dates.js";
import { OfferCode } from "./shared/offer-code.js";
import { Negotiation } from "./shared/negotiation.js";
import { rupees } from "./shared/money.js";

/**
 * Sailings between Port Amber (the mainland) and Lantern Isle, with fares and seats.
 */
export class FerryRules {
  /** The seller's code in offer codes. */
  static ID = "FERRY";

  /** The business name. */
  static NAME = "Lantern Ferry Co.";

  /** The two harbours. */
  static PORTS = { mainland: "Port Amber", island: "Lantern Isle" };

  /** Daily sailings, the same every day. */
  static SAILINGS = {
    out: ["08:30", "17:30"],
    back: ["10:00", "16:00"],
  };

  /** Seats on each sailing. */
  static CAPACITY = 40;

  /** Seats already sold on Friday sailings to the island: Fridays are nearly full. */
  static FRIDAY_SOLD = 37;

  /** Fare per passenger per sailing, in rupees. */
  static FARES = { weekday: 650, weekend: 750 };

  /** How far ahead tickets are sold, in days. */
  static BOOKING_WINDOW = 90;

  /** The most passengers on one booking. */
  static MAX_PASSENGERS = 12;

  /** Fixed terms that apply to every ticket. */
  static TERMS = [
    "Fares are fixed: Lantern Ferry does not take bids.",
    "Free change to another sailing up to 24 hours before departure. Tickets are not refundable.",
    "Board 15 minutes before departure. Bicycles and e-bikes travel free; scooters are not carried.",
  ];

  /** What the quote action is for, for its description. */
  static QUOTE_HELP = "Price a return trip between Port Amber (mainland) and Lantern Isle for a number of passengers, with the sailing times, and give its offer code. Fares are fixed.";

  /** The quote action's input. */
  static QUOTE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["out_date", "back_date", "passengers"],
    properties: {
      out_date: { type: "string", minLength: 10, maxLength: 10, description: "Day of the sailing to Lantern Isle, as YYYY-MM-DD." },
      out_time: { type: "string", enum: ["08:30", "17:30"], description: "Departure to Lantern Isle. Default 08:30." },
      back_date: { type: "string", minLength: 10, maxLength: 10, description: "Day of the sailing back to Port Amber, as YYYY-MM-DD." },
      back_time: { type: "string", enum: ["10:00", "16:00"], description: "Departure back to Port Amber. Default 16:00." },
      passengers: { type: "integer", minimum: 1, maximum: 50, description: "How many passengers." },
    },
  };

  /**
   * Turn the quote action's arguments into a request for quote().
   *
   * :param args: The action's arguments.
   * :return: The request.
   */
  static fromArgs(args) {
    return { outDate: args.out_date, outTime: args.out_time, backDate: args.back_date, backTime: args.back_time, passengers: args.passengers };
  }

  /**
   * Read a request back from an offer code, so a bid can name the code alone.
   *
   * :param offer: The decoded offer.
   * :return: The request.
   */
  static requestOf(offer) {
    return { ...offer.terms };
  }

  /**
   * The fare for one passenger on one sailing date.
   *
   * :param iso: The sailing date.
   * :return: The fare in rupees: the weekend fare on Saturday and Sunday.
   */
  static fare(iso) {
    const day = Dates.weekday(iso);
    return day === 0 || day === 6 ? FerryRules.FARES.weekend : FerryRules.FARES.weekday;
  }

  /**
   * Seats left on one sailing, after the seats sold elsewhere and this browser's bookings.
   *
   * :param direction: "out" (to the island) or "back" (to the mainland).
   * :param iso: The sailing date.
   * :param time: The departure time, such as "08:30".
   * :param ledger: This site's ledger of bookings made here.
   * :return: Seats left.
   */
  static seatsLeft(direction, iso, time, ledger) {
    let sold = 0;
    if (direction === "out" && Dates.weekday(iso) === 5) {
      sold = FerryRules.FRIDAY_SOLD;
    }
    for (const booking of ledger.all()) {
      const terms = booking.terms;
      if (direction === "out" && terms.outDate === iso && terms.outTime === time) {
        sold += terms.passengers;
      }
      if (direction === "back" && terms.backDate === iso && terms.backTime === time) {
        sold += terms.passengers;
      }
    }
    return Math.max(0, FerryRules.CAPACITY - sold);
  }

  /**
   * The public timetable for the next days, with fares and seats left.
   *
   * :param ledger: This site's ledger.
   * :param days: How many days to list from tomorrow.
   * :return: The timetable rows.
   */
  static timetable(ledger, days = 14) {
    const rows = [];
    const today = Dates.today();
    for (let offset = 1; offset <= days; offset += 1) {
      const iso = Dates.addDays(today, offset);
      rows.push({
        date: iso,
        label: Dates.label(iso),
        fare: `${rupees(FerryRules.fare(iso))}`,
        fareRupees: FerryRules.fare(iso),
        toIsland: FerryRules.SAILINGS.out.map((time) => ({ time: time, seatsLeft: FerryRules.seatsLeft("out", iso, time, ledger) })),
        toMainland: FerryRules.SAILINGS.back.map((time) => ({ time: time, seatsLeft: FerryRules.seatsLeft("back", iso, time, ledger) })),
      });
    }
    return rows;
  }

  /**
   * The public facts about the ferry, for the page and for other sites.
   *
   * :param ledger: This site's ledger.
   * :return: Plain data.
   */
  static facts(ledger) {
    const today = Dates.today();
    return {
      seller: FerryRules.NAME,
      today: today,
      todayLabel: Dates.label(today),
      route: `${FerryRules.PORTS.mainland} ⇄ ${FerryRules.PORTS.island}, 50 minutes`,
      sailingsToIsland: FerryRules.SAILINGS.out,
      sailingsToMainland: FerryRules.SAILINGS.back,
      fares: { weekday: `${rupees(FerryRules.FARES.weekday)}`, weekendSatSun: `${rupees(FerryRules.FARES.weekend)}`, per: "passenger per sailing" },
      seatsPerSailing: FerryRules.CAPACITY,
      bookableFrom: Dates.addDays(today, 1),
      bookableUntil: Dates.addDays(today, FerryRules.BOOKING_WINDOW),
      maxPassengers: FerryRules.MAX_PASSENGERS,
      terms: FerryRules.TERMS,
      nextTwoWeeks: FerryRules.timetable(ledger, 14),
    };
  }

  /**
   * Price a return trip and give its offer code.
   *
   * :param args: {outDate, backDate, passengers, outTime?, backTime?, bidTotal?}.
   * :param ledger: This site's ledger.
   * :return: The offer, or {ok: false, reason, field} for a request the site refuses.
   *   When a sailing is too full, the result is ok true with an "X" code and the reason,
   *   so a buyer's arbiter can record that this offer cannot be met.
   */
  static quote(args, ledger) {
    const today = Dates.today();
    const outTime = args.outTime || FerryRules.SAILINGS.out[0];
    const backTime = args.backTime || FerryRules.SAILINGS.back[1];
    const problem = FerryRules.requestProblem({ ...args, outTime: outTime, backTime: backTime }, today);
    if (problem) {
      return { ok: false, ...problem };
    }
    const terms = [
      `${Dates.compact(args.outDate)}T${outTime.replace(":", "")}`,
      `${Dates.compact(args.backDate)}T${backTime.replace(":", "")}`,
      `${args.passengers}P`,
    ];
    const outSeats = FerryRules.seatsLeft("out", args.outDate, outTime, ledger);
    const backSeats = FerryRules.seatsLeft("back", args.backDate, backTime, ledger);
    if (outSeats < args.passengers || backSeats < args.passengers) {
      const full = outSeats < args.passengers
        ? `the ${outTime} sailing to ${FerryRules.PORTS.island} on ${Dates.label(args.outDate)} has ${outSeats} seats left`
        : `the ${backTime} sailing to ${FerryRules.PORTS.mainland} on ${Dates.label(args.backDate)} has ${backSeats} seats left`;
      return {
        ok: true,
        available: false,
        offerCode: OfferCode.encode({ seller: FerryRules.ID, terms: terms, status: "X", total: 0 }),
        reason: `Cannot seat ${args.passengers}: ${full}.`,
        otherSailings: FerryRules.otherSailings(args, ledger),
      };
    }
    const outFare = FerryRules.fare(args.outDate);
    const backFare = FerryRules.fare(args.backDate);
    const listTotal = args.passengers * (outFare + backFare);
    // Fixed fares: the floor is the list price, so a bid never lowers it.
    const decision = Negotiation.decide(listTotal, listTotal, args.bidTotal ?? null);
    return {
      ok: true,
      available: true,
      offerCode: OfferCode.encode({ seller: FerryRules.ID, terms: terms, status: decision.status, total: decision.total }),
      total: `${rupees(decision.total)}`,
      totalRupees: decision.total,
      listTotal: `${rupees(listTotal)}`,
      decision: decision.note,
      lines: [
        `${args.passengers} × ${FerryRules.PORTS.mainland} → ${FerryRules.PORTS.island}, ${Dates.label(args.outDate)} ${outTime}: ${rupees(outFare)} each`,
        `${args.passengers} × ${FerryRules.PORTS.island} → ${FerryRules.PORTS.mainland}, ${Dates.label(args.backDate)} ${backTime}: ${rupees(backFare)} each`,
      ],
      seatsLeft: { toIsland: outSeats, toMainland: backSeats },
      terms: FerryRules.TERMS,
    };
  }

  /**
   * Find the first problem with a request, before anything is priced.
   *
   * :param args: The request, with times filled in.
   * :param today: Today's date.
   * :return: {reason, field}, or null when the request can be priced.
   */
  static requestProblem(args, today) {
    if (!Dates.isIso(args.outDate)) {
      return { reason: "The outbound date must be a date written as YYYY-MM-DD.", field: "outDate" };
    }
    if (!Dates.isIso(args.backDate)) {
      return { reason: "The return date must be a date written as YYYY-MM-DD.", field: "backDate" };
    }
    if (args.outDate <= today) {
      return { reason: `Tickets are sold from tomorrow, ${Dates.label(Dates.addDays(today, 1))}.`, field: "outDate" };
    }
    if (Dates.daysBetween(today, args.backDate) > FerryRules.BOOKING_WINDOW) {
      return { reason: `Tickets are sold up to ${FerryRules.BOOKING_WINDOW} days ahead, until ${Dates.label(Dates.addDays(today, FerryRules.BOOKING_WINDOW))}.`, field: "backDate" };
    }
    if (args.backDate < args.outDate) {
      return { reason: "The return must be on or after the outbound date.", field: "backDate" };
    }
    if (!Number.isInteger(args.passengers) || args.passengers < 1 || args.passengers > FerryRules.MAX_PASSENGERS) {
      return { reason: `A booking is for 1 to ${FerryRules.MAX_PASSENGERS} passengers.`, field: "passengers" };
    }
    if (!FerryRules.SAILINGS.out.includes(args.outTime)) {
      return { reason: `Sailings to ${FerryRules.PORTS.island} leave at ${FerryRules.SAILINGS.out.join(" and ")}.`, field: "outTime" };
    }
    if (!FerryRules.SAILINGS.back.includes(args.backTime)) {
      return { reason: `Sailings to ${FerryRules.PORTS.mainland} leave at ${FerryRules.SAILINGS.back.join(" and ")}.`, field: "backTime" };
    }
    if (args.backDate === args.outDate && args.backTime <= args.outTime) {
      return { reason: "On a same-day return, the return sailing must leave after the outbound one.", field: "backTime" };
    }
    if (args.bidTotal !== undefined && (!Number.isInteger(args.bidTotal) || args.bidTotal < 0)) {
      return { reason: "A bid is a whole number of rupees.", field: "bidTotal" };
    }
    return null;
  }

  /**
   * Other outbound sailings near the requested one with enough seats.
   *
   * :param args: The request.
   * :param ledger: This site's ledger.
   * :return: Up to four sailings, each with its date, time and seats left.
   */
  static otherSailings(args, ledger) {
    const found = [];
    for (let offset = -1; offset <= 3 && found.length < 4; offset += 1) {
      const iso = Dates.addDays(args.outDate, offset);
      if (iso <= Dates.today()) {
        continue;
      }
      for (const time of FerryRules.SAILINGS.out) {
        const seats = FerryRules.seatsLeft("out", iso, time, ledger);
        if (seats >= args.passengers && found.length < 4) {
          found.push({ date: iso, label: Dates.label(iso), time: time, seatsLeft: seats });
        }
      }
    }
    return found;
  }

  /**
   * Check an offer code before booking it: it must be this seller's, and its terms must
   * still be on sale at its price today.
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
    if (offer.seller !== FerryRules.ID) {
      return { ok: false, reason: `That code is from ${offer.sellerName}, not ${FerryRules.NAME}.` };
    }
    if (offer.status === "X") {
      return { ok: false, reason: "That code records that the sailing could not seat the group, so there is nothing to book." };
    }
    if (ledger.findByCode(offer.code)) {
      return { ok: false, reason: `That offer is already booked, as ${ledger.findByCode(offer.code).reference}.` };
    }
    const terms = offer.terms;
    const again = FerryRules.quote({
      outDate: terms.outDate,
      outTime: terms.outTime,
      backDate: terms.backDate,
      backTime: terms.backTime,
      passengers: terms.passengers,
    }, ledger);
    if (!again.ok) {
      return { ok: false, reason: again.reason };
    }
    if (!again.available) {
      return { ok: false, reason: `That offer can no longer be booked: ${again.reason}` };
    }
    if (again.totalRupees !== offer.total) {
      return { ok: false, reason: `The fare for that offer is now ${rupees(again.totalRupees)}, not ${rupees(offer.total)}. Ask for a new offer code.` };
    }
    return {
      ok: true,
      offer: offer,
      lines: [...again.lines, `Total: ${rupees(offer.total)} for ${terms.passengers} passengers`, ...FerryRules.TERMS.slice(1)],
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
    const name = String(details.name || "").trim();
    const email = String(details.email || "").trim();
    if (name.length < 2) {
      errors.name = "Enter the lead passenger's name.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Enter an email address for the tickets, such as name@example.com.";
    }
    return errors;
  }

  /**
   * Book an offer code for the visitor.
   *
   * :param code: The offer code.
   * :param details: The lead passenger's {name, email}.
   * :param ledger: This site's ledger.
   * :return: {ok: true, reference, summary} or {ok: false, reason}.
   */
  static book(code, details, ledger) {
    const check = FerryRules.checkBooking(code, ledger);
    if (!check.ok) {
      return check;
    }
    const errors = FerryRules.detailErrors(details);
    if (Object.keys(errors).length) {
      return { ok: false, reason: Object.values(errors).join(" "), errors: errors };
    }
    const booking = ledger.add("LF", check.offer, details);
    const terms = check.offer.terms;
    return {
      ok: true,
      reference: booking.reference,
      summary: `${terms.passengers} return tickets, ${Dates.short(terms.outDate)} ${terms.outTime} out and ${Dates.short(terms.backDate)} ${terms.backTime} back, ${rupees(check.offer.total)}.`,
    };
  }
}
