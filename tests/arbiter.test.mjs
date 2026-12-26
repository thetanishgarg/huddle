// The arbiter: dates, shopping lists, verdicts, bids, shares, and the demo story.
import assert from "node:assert/strict";
import test from "node:test";
import { Arbiter, Dates, FerryRules, FleetRules, OfferCode, StayRules, TODAY, ledgers, quoteAll, sampleGroup } from "./helpers.mjs";

const briefs = await sampleGroup();
const FRIDAY = Dates.comingFriday(TODAY);

/**
 * Run one round: plan, quote with the sellers' own rules, settle.
 *
 * :param group: The briefs.
 * :param trip: {start, nights}.
 * :param books: The sellers' ledgers.
 * :return: {plan, quotes, round, verdict}.
 */
function round(group, trip, books = ledgers()) {
  const plan = Arbiter.planRound(group, trip, TODAY);
  assert.equal(plan.ok, true, plan.reason);
  const quotes = quoteAll(plan, books);
  const read = Arbiter.readOffers(Object.values(quotes).map((quote) => quote.offerCode), plan.trip, plan.list);
  assert.deepEqual(read.problems, []);
  const state = { trip: plan.trip, list: plan.list, offers: read.offers };
  return { plan, quotes, round: state, verdict: Arbiter.settle(group, state, TODAY) };
}

test("the demo story: Friday fails on the ferry, Saturday is over budget, bids land a deal", () => {
  const books = ledgers();
  const first = round(briefs, { start: "coming_friday", nights: 2 }, books);
  assert.equal(first.plan.trip.start, FRIDAY);
  assert.equal(first.verdict.status, "unavailable");
  assert.match(first.verdict.summary, /Lantern Ferry/);
  assert.deepEqual(first.verdict.suggestedStarts, [Dates.addDays(FRIDAY, 1)]);

  const second = round(briefs, { start: first.verdict.suggestedStarts[0], nights: 2 }, books);
  assert.equal(second.verdict.status, "over_budget");
  assert.deepEqual(second.verdict.fits.map((friend) => friend.fits), [true, false, true, true]);
  assert.deepEqual(second.verdict.bids.map((bid) => bid.kind), ["stay", "wheels"]);

  const answers = {
    stay: StayRules.quote({ ...StayRules.requestOf(second.round.offers.stay), bidTotal: second.verdict.bids[0].bid }, books.stay),
    wheels: FleetRules.quote({ ...FleetRules.requestOf(second.round.offers.wheels), bidTotal: second.verdict.bids[1].bid }, books.wheels),
  };
  assert.equal(OfferCode.decode(answers.stay.offerCode).status, "A", "Driftwood accepts");
  assert.equal(OfferCode.decode(answers.wheels.offerCode).status, "C", "Sea Sprite counters");
  const read = Arbiter.readOffers([answers.stay.offerCode, answers.wheels.offerCode], second.plan.trip, second.plan.list);
  const third = Arbiter.settle(briefs, { ...second.round, offers: { ...second.round.offers, ...read.offers } }, TODAY);
  assert.equal(third.status, "deal_ready");
  const total = third.shares.reduce((sum, share) => sum + share.share, 0);
  assert.equal(total, third.total, "shares add up to the total");
  for (const share of third.shares) {
    assert.ok(share.share <= briefs.find((brief) => brief.id === share.id).budget);
  }
  for (const code of third.codes) {
    const rules = [FerryRules, StayRules, FleetRules].find((each) => code.includes(`-${each.ID}-`));
    const ledger = { FERRY: books.ferry, DRIFT: books.stay, SPRITE: books.wheels }[rules.ID];
    assert.equal(rules.checkBooking(code, ledger).ok, true, `${code} is bookable`);
  }
});

test("no verdict or plan ever contains a budget", () => {
  const budgets = briefs.flatMap((brief) => [String(brief.budget), brief.budget.toLocaleString("en-IN")]);
  const results = [
    Arbiter.planRound(briefs, { start: "coming_friday", nights: 2 }, TODAY),
    Arbiter.planRound(briefs, { start: Dates.addDays(FRIDAY, 2), nights: 2 }, TODAY),
    round(briefs, { start: "coming_friday", nights: 2 }).verdict,
    round(briefs, { start: "coming_saturday", nights: 2 }).verdict,
  ];
  for (const result of results) {
    const text = JSON.stringify(result);
    for (const budget of budgets) {
      assert.ok(!new RegExp(`(^|[^0-9,])${budget}([^0-9,]|$)`).test(text), `budget ${budget} leaked: ${text}`);
    }
  }
});

test("dates outside someone's window are refused with dates that fit everyone", () => {
  const plan = Arbiter.planRound(briefs, { start: Dates.addDays(FRIDAY, 2), nights: 2 }, TODAY);
  assert.equal(plan.ok, false);
  assert.match(plan.reason, /4 of the 4 friends/);
  assert.deepEqual(plan.suggestedStarts, [FRIDAY, Dates.addDays(FRIDAY, 1)]);
  const tooLong = Arbiter.planRound(briefs, { start: FRIDAY, nights: 4 }, TODAY);
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.suggestion, /No 4-night trip/);
  assert.equal(Arbiter.planRound(briefs, { start: "next week", nights: 2 }, TODAY).ok, false);
  assert.equal(Arbiter.planRound(briefs, { start: TODAY, nights: 2 }, TODAY).ok, false);
});

test("shopping lists follow must-haves", () => {
  const plain = briefs.map((brief) => ({ ...brief, needs: [] }));
  assert.deepEqual(Arbiter.shoppingList(plain), { rooms: { sea_view_twin: 0, garden_twin: 0, bunk_room: 1 }, vehicles: { twin_scooter: 2, ebike: 0 } });
  assert.deepEqual(Arbiter.shoppingList(briefs), { rooms: { sea_view_twin: 1, garden_twin: 1, bunk_room: 0 }, vehicles: { twin_scooter: 2, ebike: 1 } });
  const three = briefs.slice(0, 3).map((brief) => ({ ...brief, needs: ["sea_view", "prefers_ebike"] }));
  assert.deepEqual(Arbiter.shoppingList(three), { rooms: { sea_view_twin: 2, garden_twin: 0, bunk_room: 0 }, vehicles: { twin_scooter: 0, ebike: 3 } });
  const riders = briefs.map((brief) => ({ ...brief, needs: ["rides_scooter"] }));
  assert.equal(Arbiter.shoppingList(riders).vehicles.twin_scooter, 4, "everyone who wants to ride gets a scooter");
});

test("every request stays under the consent card's 140 characters and names no one", () => {
  const plan = Arbiter.planRound(briefs, { start: "coming_saturday", nights: 2 }, TODAY);
  const second = round(briefs, { start: "coming_saturday", nights: 2 });
  const texts = [...Object.values(plan.requests), ...Object.values(second.verdict.requests), ...Object.values(Arbiter.bookingRequests(second.round.offers, "HUD-ABCD"))];
  for (const text of texts) {
    assert.ok(text.length <= 140, `${text.length}: ${text}`);
    for (const brief of briefs) {
      assert.ok(!text.includes(brief.name), text);
    }
  }
});

test("offer codes for other terms are left out of a round", () => {
  const second = round(briefs, { start: "coming_saturday", nights: 2 });
  const other = StayRules.quote({ checkin: Dates.addDays(FRIDAY, 1), nights: 2, rooms: { bunk_room: 1 } }, ledgers().stay);
  const read = Arbiter.readOffers([other.offerCode, "HUD1-junk"], second.plan.trip, second.plan.list);
  assert.equal(Object.keys(read.offers).length, 0);
  assert.equal(read.problems.length, 2);
});

test("a deal too far over budget is no deal, with a suggestion", () => {
  const poor = briefs.map((brief) => ({ ...brief, budget: 2000 }));
  const result = round(poor, { start: "coming_saturday", nights: 2 }).verdict;
  assert.equal(result.status, "no_deal");
  assert.match(result.suggestion, /1 night/);
});

test("a missing seller's offer keeps the round waiting", () => {
  const second = round(briefs, { start: "coming_saturday", nights: 2 });
  const { wheels, ...rest } = second.round.offers;
  const verdict = Arbiter.settle(briefs, { ...second.round, offers: rest }, TODAY);
  assert.equal(verdict.status, "waiting");
  assert.deepEqual(verdict.missing, ["Sea Sprite Scooters"]);
  assert.ok(wheels);
});

test("bad briefs are refused", () => {
  assert.ok(Arbiter.briefsProblem([briefs[0]]));
  assert.ok(Arbiter.briefsProblem([briefs[0], { ...briefs[1], id: briefs[0].id }]));
  assert.ok(Arbiter.briefsProblem([briefs[0], { ...briefs[1], budget: -5 }]));
  assert.ok(Arbiter.briefsProblem([briefs[0], { ...briefs[1], needs: ["jacuzzi"] }]));
  assert.ok(Arbiter.briefsProblem([briefs[0], { ...briefs[1], latest: "2020-01-01" }]));
  assert.equal(Arbiter.briefsProblem(briefs), null);
});
