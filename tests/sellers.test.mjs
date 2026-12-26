// The three sellers' own rules: prices, seats and rooms, bids and bookings.
import assert from "node:assert/strict";
import test from "node:test";
import { Dates, FerryRules, FleetRules, Ledger, OfferCode, StayRules, TODAY } from "./helpers.mjs";

const FRIDAY = Dates.comingFriday(TODAY);
const SATURDAY = Dates.addDays(FRIDAY, 1);
const MONDAY = Dates.addDays(FRIDAY, 3);

test("the coming Friday is at least three days away", () => {
  assert.equal(FRIDAY, "2027-01-15");
  assert.equal(Dates.comingFriday("2027-01-13"), "2027-01-22");
  assert.equal(Dates.comingFriday("2027-01-12"), "2027-01-15");
});

test("ferry fares: weekday ₹650, weekend ₹750, per passenger per sailing", () => {
  const quote = FerryRules.quote({ outDate: SATURDAY, backDate: MONDAY, passengers: 4 }, new Ledger("FERRY", null));
  assert.equal(quote.available, true);
  assert.equal(quote.totalRupees, 4 * (750 + 650));
  assert.equal(OfferCode.decode(quote.offerCode).total, 5600);
});

test("Friday sailings to the island have 3 seats, so 4 passengers get an X code", () => {
  const ledger = new Ledger("FERRY", null);
  const quote = FerryRules.quote({ outDate: FRIDAY, backDate: Dates.addDays(FRIDAY, 2), passengers: 4 }, ledger);
  assert.equal(quote.ok, true);
  assert.equal(quote.available, false);
  assert.equal(OfferCode.decode(quote.offerCode).status, "X");
  assert.match(quote.reason, /3 seats left/);
  assert.ok(quote.otherSailings.length > 0 && quote.otherSailings.every((sailing) => sailing.seatsLeft >= 4));
  assert.equal(FerryRules.quote({ outDate: FRIDAY, backDate: Dates.addDays(FRIDAY, 2), passengers: 3 }, ledger).available, true);
});

test("the ferry refuses bad requests without changing anything", () => {
  const ledger = new Ledger("FERRY", null);
  const cases = [
    [{ outDate: TODAY, backDate: MONDAY, passengers: 2 }, "outDate"],
    [{ outDate: MONDAY, backDate: SATURDAY, passengers: 2 }, "backDate"],
    [{ outDate: SATURDAY, backDate: MONDAY, passengers: 13 }, "passengers"],
    [{ outDate: SATURDAY, backDate: MONDAY, passengers: 2, outTime: "09:00" }, "outTime"],
    [{ outDate: SATURDAY, backDate: SATURDAY, passengers: 2, outTime: "17:30", backTime: "16:00" }, "backTime"],
  ];
  for (const [args, field] of cases) {
    const result = FerryRules.quote(args, ledger);
    assert.equal(result.ok, false, JSON.stringify(args));
    assert.equal(result.field, field);
  }
  assert.deepEqual(ledger.all(), []);
});

test("ferry fares are fixed: a bid keeps the list price", () => {
  const ledger = new Ledger("FERRY", null);
  const quote = FerryRules.quote({ outDate: SATURDAY, backDate: MONDAY, passengers: 4, bidTotal: 4000 }, ledger);
  assert.equal(quote.totalRupees, 5600);
  assert.equal(OfferCode.decode(quote.offerCode).status, "Q");
});

test("Driftwood prices: Friday and Saturday nights are 15% more", () => {
  const ledger = new Ledger("DRIFT", null);
  const quote = StayRules.quote({ checkin: SATURDAY, nights: 2, rooms: { sea_view_twin: 1, garden_twin: 1 } }, ledger);
  // Saturday night uplifted, Sunday night not.
  assert.equal(quote.totalRupees, (4830 + 4200) + (3680 + 3200));
  const weekday = StayRules.quote({ checkin: MONDAY, nights: 2, rooms: { garden_twin: 1 } }, ledger);
  assert.equal(weekday.totalRupees, 6400);
});

test("Driftwood's stay rules: Saturday stays are at least 2 nights, rooms are limited", () => {
  const ledger = new Ledger("DRIFT", null);
  assert.equal(StayRules.quote({ checkin: SATURDAY, nights: 1, rooms: { garden_twin: 1 } }, ledger).field, "nights");
  assert.equal(StayRules.quote({ checkin: SATURDAY, nights: 2, rooms: { sea_view_twin: 3 } }, ledger).field, "rooms");
  assert.equal(StayRules.quote({ checkin: SATURDAY, nights: 2, rooms: {} }, ledger).field, "rooms");
});

test("Driftwood answers bids: accept at or above the floor, counter below it", () => {
  const ledger = new Ledger("DRIFT", null);
  const list = StayRules.quote({ checkin: SATURDAY, nights: 2, rooms: { sea_view_twin: 1, garden_twin: 1 } }, ledger);
  const request = StayRules.requestOf(OfferCode.decode(list.offerCode));
  const floor = Math.ceil(list.totalRupees * 0.9);
  const accepted = StayRules.quote({ ...request, bidTotal: floor }, ledger);
  assert.equal(OfferCode.decode(accepted.offerCode).status, "A");
  assert.equal(accepted.totalRupees, floor);
  const low = StayRules.quote({ ...request, bidTotal: floor - 1 }, ledger);
  const counter = OfferCode.decode(low.offerCode);
  assert.equal(counter.status, "C");
  assert.ok(counter.total >= floor && counter.total < list.totalRupees);
  const above = StayRules.quote({ ...request, bidTotal: list.totalRupees + 500 }, ledger);
  assert.equal(above.totalRupees, list.totalRupees, "a bid over the list price pays the list price");
  // The floor itself never appears in a quote or a counter-offer.
  assert.ok(counter.total > floor, "this counter is above the floor");
  for (const reply of [list, low]) {
    assert.ok(!JSON.stringify(reply).includes(String(floor)), "the floor is not revealed");
  }
});

test("a single room gets no discount on a short stay", () => {
  const ledger = new Ledger("DRIFT", null);
  const list = StayRules.quote({ checkin: MONDAY, nights: 2, rooms: { garden_twin: 1 } }, ledger);
  const bid = StayRules.quote({ checkin: MONDAY, nights: 2, rooms: { garden_twin: 1 }, bidTotal: list.totalRupees - 100 }, ledger);
  assert.equal(OfferCode.decode(bid.offerCode).status, "Q");
});

test("Sea Sprite prices per vehicle per day and counters a deep bid", () => {
  const ledger = new Ledger("SPRITE", null);
  const list = FleetRules.quote({ start: SATURDAY, days: 2, vehicles: { twin_scooter: 2, ebike: 1 } }, ledger);
  assert.equal(list.totalRupees, 2 * 700 * 2 + 450 * 2);
  const request = FleetRules.requestOf(OfferCode.decode(list.offerCode));
  const bid = FleetRules.quote({ ...request, bidTotal: 3430 }, ledger);
  const counter = OfferCode.decode(bid.offerCode);
  assert.equal(counter.status, "C");
  assert.equal(counter.total, 3570);
});

test("booking checks the code, then uses up seats, rooms and vehicles", () => {
  const ferryLedger = new Ledger("FERRY", null);
  const ferry = FerryRules.quote({ outDate: SATURDAY, backDate: MONDAY, passengers: 4 }, ferryLedger);
  assert.equal(FerryRules.book(ferry.offerCode, { name: "A", email: "bad" }, ferryLedger).ok, false);
  const booked = FerryRules.book(ferry.offerCode, { name: "Asha", email: "asha@example.com" }, ferryLedger);
  assert.equal(booked.ok, true);
  assert.match(booked.reference, /^LF-[0-9A-Z]{4}$/);
  assert.equal(FerryRules.book(ferry.offerCode, { name: "Asha", email: "asha@example.com" }, ferryLedger).ok, false, "no double booking");
  assert.equal(FerryRules.seatsLeft("out", SATURDAY, "08:30", ferryLedger), 36);

  const stayLedger = new Ledger("DRIFT", null);
  const stay = StayRules.quote({ checkin: SATURDAY, nights: 2, rooms: { sea_view_twin: 2 } }, stayLedger);
  assert.equal(StayRules.book(stay.offerCode, { name: "Asha", email: "asha@example.com" }, stayLedger).ok, true);
  const full = StayRules.quote({ checkin: Dates.addDays(SATURDAY, 1), nights: 2, rooms: { sea_view_twin: 1 } }, stayLedger);
  assert.equal(full.available, false);

  const wheelLedger = new Ledger("SPRITE", null);
  const wheels = FleetRules.quote({ start: SATURDAY, days: 2, vehicles: { twin_scooter: 2 } }, wheelLedger);
  const countered = FleetRules.quote({ ...FleetRules.requestOf(OfferCode.decode(wheels.offerCode)), bidTotal: 2000 }, wheelLedger);
  assert.equal(FleetRules.book(countered.offerCode, { name: "Rohan", email: "rohan@example.com" }, wheelLedger).ok, true, "a counter-offer can be booked at its total");
  assert.equal(FleetRules.vehiclesLeft(FleetRules.VEHICLES[0], SATURDAY, wheelLedger), 4);
});

test("a seller refuses another seller's code, and a changed price", () => {
  const ledger = new Ledger("DRIFT", null);
  const ferry = FerryRules.quote({ outDate: SATURDAY, backDate: MONDAY, passengers: 2 }, new Ledger("FERRY", null));
  assert.match(StayRules.checkBooking(ferry.offerCode, ledger).reason, /from Lantern Ferry/);
  const fake = OfferCode.encode({ seller: "DRIFT", terms: [Dates.compact(SATURDAY), "2N", "GT1"], status: "A", total: 100 });
  assert.equal(StayRules.checkBooking(fake, ledger).ok, false, "a valid-looking code below the floor is not booked");
});
