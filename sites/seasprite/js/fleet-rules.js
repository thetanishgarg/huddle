// Sea Sprite Scooters' own business rules: vehicles, day rates, availability, bids and
// bookings. The page, its assistant, the action bridge and the booking window all use
// this one module, so every way in follows the same rules. It never touches the page.
import { Dates } from "./shared/dates.js";
import { OfferCode } from "./shared/offer-code.js";
import { Negotiation } from "./shared/negotiation.js";
import { rupees } from "./shared/money.js";

/**
 * A scooter and e-bike rental by the Lantern Isle ferry pier.
 */
export class FleetRules {
  /** The seller's code in offer codes. */
  static ID = "SPRITE";

  /** The business name. */
  static NAME = "Sea Sprite Scooters";

  /** The vehicles. code is the vehicle's code in offer codes. */
  static VEHICLES = [
    { id: "twin_scooter", code: "S", name: "Twin-seat scooter", riders: 2, fleet: 6, daily: 700, about: "125 cc, seats a rider and a passenger. The rider needs a two-wheeler licence." },
    { id: "ebike", code: "E", name: "E-bike", riders: 1, fleet: 4, daily: 450, about: "Pedal-assist, 60 km range. No licence needed." },
  ];

  /** The longest rental, in days. */
  static MAX_DAYS = 10;

  /** How far ahead the rental takes bookings, in days. */
  static BOOKING_WINDOW = 90;

  /** Terms that apply to every rental. */
  static TERMS = [
    "Pick up and drop off at the ferry pier, 8 am to 7 pm.",
    "Helmets are included.",
    "A refundable deposit of ₹1,000 per scooter is taken at pick-up.",
    "Free cancellation up to 24 hours before pick-up.",
  ];

  /** What the quote action is for, for its description. */
  static QUOTE_HELP = "Price a rental at Sea Sprite Scooters: pick-up date, days and how many of each vehicle, and give its offer code.";

  /** The quote action's input. */
  static QUOTE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["start", "days"],
    properties: {
      start: { type: "string", minLength: 10, maxLength: 10, description: "Pick-up date, as YYYY-MM-DD." },
      days: { type: "integer", minimum: 1, maximum: 30, description: "Days in the rental." },
      twin_scooter: { type: "integer", minimum: 0, maximum: 20, description: "How many twin-seat scooters (rider and passenger)." },
      ebike: { type: "integer", minimum: 0, maximum: 20, description: "How many e-bikes (one rider each)." },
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
      start: args.start,
      days: args.days,
      vehicles: { twin_scooter: args.twin_scooter || 0, ebike: args.ebike || 0 },
    };
  }

  /**
   * The share of the list price Sea Sprite will give up, by rental size. This is the
   * seller's private floor. It is used here to answer a bid and never put in any reply.
   *
   * :param days: Days in the rental.
   * :param vehicles: Vehicles in the rental.
   * :return: The largest discount Sea Sprite accepts, such as 0.06.
   */
  static maxDiscount(days, vehicles) {
    if (vehicles >= 2 && days >= 2) {
      return days >= 4 ? 0.12 : 0.06;
    }
    return 0;
  }

  /**
   * Vehicles of one kind left on one day, after this browser's bookings.
   *
   * :param vehicle: The vehicle from VEHICLES.
   * :param iso: The day.
   * :param ledger: This site's ledger.
   * :return: Vehicles left.
   */
  static vehiclesLeft(vehicle, iso, ledger) {
    let taken = 0;
    for (const booking of ledger.all()) {
      const terms = booking.terms;
      const offset = Dates.daysBetween(terms.start, iso);
      if (offset >= 0 && offset < terms.days) {
        taken += terms.vehicles[vehicle.code] || 0;
      }
    }
    return Math.max(0, vehicle.fleet - taken);
  }

  /**
   * The public facts about the rental, for the page and for other sites.
   *
   * :return: Plain data.
   */
  static facts() {
    const today = Dates.today();
    return {
      seller: FleetRules.NAME,
      today: today,
      todayLabel: Dates.label(today),
      where: "Lantern Isle ferry pier",
      vehicles: FleetRules.VEHICLES.map((vehicle) => ({
        id: vehicle.id,
        name: vehicle.name,
        riders: vehicle.riders,
        about: vehicle.about,
        perDay: `${rupees(vehicle.daily)}`,
        inFleet: vehicle.fleet,
      })),
      maxDays: FleetRules.MAX_DAYS,
      bookableUntil: Dates.addDays(today, FleetRules.BOOKING_WINDOW),
      bids: "Groups renting two or more vehicles for two or more days may make an offer. We answer every bid at once: we accept it or make a counter-offer.",
      terms: FleetRules.TERMS,
    };
  }

  /**
   * Price a rental and give its offer code. With a bid, answer the bid.
   *
   * :param args: {start, days, vehicles: {twin_scooter, ebike}, bidTotal?}.
   * :param ledger: This site's ledger.
   * :return: The offer, or {ok: false, reason, field} for a request the site refuses.
   *   When the vehicles are not free, the result is ok true with an "X" code and the reason.
   */
  static quote(args, ledger) {
    const today = Dates.today();
    const problem = FleetRules.requestProblem(args, today);
    if (problem) {
      return { ok: false, ...problem };
    }
    const counts = {};
    let vehicleCount = 0;
    let riders = 0;
    for (const vehicle of FleetRules.VEHICLES) {
      counts[vehicle.code] = args.vehicles[vehicle.id] || 0;
      vehicleCount += counts[vehicle.code];
      riders += counts[vehicle.code] * vehicle.riders;
    }
    const terms = [Dates.compact(args.start), `${args.days}D`, OfferCode.writeItems(counts, OfferCode.VEHICLE_CODES)];
    let listTotal = 0;
    const lines = [];
    for (const vehicle of FleetRules.VEHICLES) {
      const count = counts[vehicle.code];
      if (!count) {
        continue;
      }
      for (let day = 0; day < args.days; day += 1) {
        const iso = Dates.addDays(args.start, day);
        const left = FleetRules.vehiclesLeft(vehicle, iso, ledger);
        if (left < count) {
          return {
            ok: true,
            available: false,
            offerCode: OfferCode.encode({ seller: FleetRules.ID, terms: terms, status: "X", total: 0 }),
            reason: `Only ${left} ${vehicle.name}(s) are free on ${Dates.label(iso)}.`,
          };
        }
      }
      listTotal += count * vehicle.daily * args.days;
      lines.push(`${count} × ${vehicle.name} for ${args.days} days: ${rupees(vehicle.daily * args.days)} each`);
    }
    const floor = Math.ceil(listTotal * (1 - FleetRules.maxDiscount(args.days, vehicleCount)));
    const decision = Negotiation.decide(listTotal, floor, args.bidTotal ?? null);
    return {
      ok: true,
      available: true,
      offerCode: OfferCode.encode({ seller: FleetRules.ID, terms: terms, status: decision.status, total: decision.total }),
      total: `${rupees(decision.total)}`,
      totalRupees: decision.total,
      listTotal: `${rupees(listTotal)}`,
      decision: decision.note,
      pickUp: Dates.label(args.start),
      dropOff: Dates.label(Dates.addDays(args.start, args.days - 1)),
      riders: riders,
      lines: lines,
      terms: FleetRules.TERMS,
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
    if (!Dates.isIso(args.start)) {
      return { reason: "The pick-up date must be a date written as YYYY-MM-DD.", field: "start" };
    }
    if (args.start <= today) {
      return { reason: `We take bookings from tomorrow, ${Dates.label(Dates.addDays(today, 1))}.`, field: "start" };
    }
    if (Dates.daysBetween(today, args.start) > FleetRules.BOOKING_WINDOW) {
      return { reason: `We take bookings up to ${FleetRules.BOOKING_WINDOW} days ahead.`, field: "start" };
    }
    if (!Number.isInteger(args.days) || args.days < 1 || args.days > FleetRules.MAX_DAYS) {
      return { reason: `A rental is 1 to ${FleetRules.MAX_DAYS} days.`, field: "days" };
    }
    const vehicles = args.vehicles || {};
    let total = 0;
    for (const vehicle of FleetRules.VEHICLES) {
      const count = vehicles[vehicle.id] || 0;
      if (!Number.isInteger(count) || count < 0 || count > vehicle.fleet) {
        return { reason: `We have ${vehicle.fleet} ${vehicle.name}s.`, field: "vehicles" };
      }
      total += count;
    }
    if (total === 0) {
      return { reason: "Choose at least one vehicle.", field: "vehicles" };
    }
    if (args.bidTotal !== undefined && (!Number.isInteger(args.bidTotal) || args.bidTotal < 0)) {
      return { reason: "A bid is a whole number of rupees.", field: "bidTotal" };
    }
    return null;
  }

  /**
   * Read a rental request back from an offer code, so a bid can name the code alone.
   *
   * :param offer: The decoded offer.
   * :return: The request's start, days and vehicles.
   */
  static requestOf(offer) {
    const vehicles = {};
    for (const vehicle of FleetRules.VEHICLES) {
      vehicles[vehicle.id] = offer.terms.vehicles[vehicle.code] || 0;
    }
    return { start: offer.terms.start, days: offer.terms.days, vehicles: vehicles };
  }

  /**
   * Check an offer code before booking it.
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
    if (offer.seller !== FleetRules.ID) {
      return { ok: false, reason: `That code is from ${offer.sellerName}, not ${FleetRules.NAME}.` };
    }
    if (offer.status === "X") {
      return { ok: false, reason: "That code records that the vehicles were not free, so there is nothing to book." };
    }
    if (ledger.findByCode(offer.code)) {
      return { ok: false, reason: `That offer is already booked, as ${ledger.findByCode(offer.code).reference}.` };
    }
    const request = FleetRules.requestOf(offer);
    const again = FleetRules.quote(offer.status === "Q" ? request : { ...request, bidTotal: offer.total }, ledger);
    if (!again.ok) {
      return { ok: false, reason: again.reason };
    }
    if (!again.available) {
      return { ok: false, reason: `That offer can no longer be booked: ${again.reason}` };
    }
    if (again.totalRupees !== offer.total) {
      return { ok: false, reason: "That price is no longer offered. Ask for a new offer code." };
    }
    return {
      ok: true,
      offer: offer,
      lines: [
        ...again.lines,
        `Pick up ${again.pickUp}, drop off ${again.dropOff}`,
        `Total: ${rupees(offer.total)}${offer.status === "Q" ? "" : ` (agreed offer; list price ${again.listTotal})`}`,
        FleetRules.TERMS[2],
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
      errors.name = "Enter the name the rental is under.";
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
    const check = FleetRules.checkBooking(code, ledger);
    if (!check.ok) {
      return check;
    }
    const errors = FleetRules.detailErrors(details);
    if (Object.keys(errors).length) {
      return { ok: false, reason: Object.values(errors).join(" "), errors: errors };
    }
    const booking = ledger.add("SS", check.offer, details);
    const terms = check.offer.terms;
    const vehicles = FleetRules.VEHICLES.filter((vehicle) => terms.vehicles[vehicle.code]).map((vehicle) => `${terms.vehicles[vehicle.code]} × ${vehicle.name}`).join(", ");
    return {
      ok: true,
      reference: booking.reference,
      summary: `${vehicles}, ${terms.days} days from ${Dates.short(terms.start)}, ${rupees(check.offer.total)}.`,
    };
  }
}
