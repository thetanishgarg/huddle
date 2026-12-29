// The page keeps each seller's offer code as soon as it reaches an agent, so a round that
// runs out of time keeps the answers that arrived.
import assert from "node:assert/strict";
import test from "node:test";
import { Arbiter, ledgers, load, quoteAll } from "./helpers.mjs";

const { App } = await load("huddle", "js/huddle-page.js");

test("offer codes found in tool results fill the round, and the next step asks only the missing sellers", () => {
  const page = App.page;
  page.useExample?.();
  const started = page.planRound({ start_date: "coming_saturday", nights: 2 });
  assert.equal(started.ok, true, started.reason);
  const round = page.current();
  const plan = Arbiter.planRound(page.vault, { start: round.trip.start, nights: round.trip.nights });
  const quotes = quoteAll(plan, ledgers());
  const [first, ...rest] = Object.values(quotes);

  assert.deepEqual(page.noteOffers(JSON.stringify(first)), [Object.keys(quotes)[0]]);
  assert.equal(page.noteOffers(JSON.stringify(first)).length, 0, "the same code twice changes nothing");
  assert.equal(page.getState().next.requests.length, 2);

  page.noteOffers(rest.map((quote) => `Here is the offer: ${quote.offerCode}`).join("\n"));
  assert.equal(Object.keys(page.current().offers).length, 3);
  assert.equal(page.getState().next.step, "Settle the round");

  // The planner may settle with only the newest code: the round keeps the rest.
  const verdict = page.settle({ offer_codes: [rest[rest.length - 1].offerCode] });
  assert.equal(verdict.ok, true);
  assert.notEqual(verdict.status, "waiting");
});

test("text with no offer code changes nothing", () => {
  assert.deepEqual(App.page.noteOffers("no codes here"), []);
});
