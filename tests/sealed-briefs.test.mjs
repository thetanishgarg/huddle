// Sealed briefs for a real group, and the privacy ledger's budget check.
import assert from "node:assert/strict";
import test from "node:test";
import { load, TODAY } from "./helpers.mjs";

const { SealedBrief } = await load("huddle", "js/sealed-brief.js");
const { PrivacyLedger } = await load("huddle", "js/privacy-ledger.js");
const { HuddlePage } = await load("huddle", "js/huddle-page.js");

const BRIEF = { name: "Priya", earliest: "2027-01-15", latest: "2027-01-18", budget: 7200, needs: ["sea_view"] };
const BASE = "https://example.github.io/huddle/";

test("a brief sealed to a group opens only with that group's key", async () => {
  const group = await SealedBrief.createGroup("Goa trip");
  const invite = SealedBrief.readInvite(new URL(SealedBrief.inviteLink(BASE, group)).hash);
  assert.equal(invite.id, group.id);
  assert.equal(invite.tripName, "Goa trip");
  const sealed = await SealedBrief.seal(invite, BRIEF);
  assert.ok(!sealed.includes("7200") && !sealed.includes("Priya"), "the sealed text shows neither the budget nor the name");
  const link = SealedBrief.returnLink(`${BASE}brief.html#join=x`, sealed);
  assert.ok(link.startsWith(`${BASE}#sealed=HB1.`), "the brief travels in the fragment, which never reaches a server");
  assert.equal(SealedBrief.find(link), sealed);
  const opened = await SealedBrief.open(group, SealedBrief.find(link));
  assert.equal(opened.name, "Priya");
  assert.equal(opened.budget, 7200);
  assert.deepEqual(opened.needs, ["sea_view"]);
  const other = await SealedBrief.createGroup("Another trip");
  await assert.rejects(SealedBrief.open(other, sealed), /different Huddle/);
});

test("a changed sealed brief is refused", async () => {
  const group = await SealedBrief.createGroup("Trip");
  const sealed = await SealedBrief.seal(group, BRIEF);
  const parts = sealed.split(".");
  const last = parts[4];
  parts[4] = `${last.slice(0, -2)}${last.at(-2) === "A" ? "B" : "A"}${last.at(-1)}`;
  await assert.rejects(SealedBrief.open(group, parts.join(".")), /damaged or was changed/);
});

test("an organizer's own group fills from sealed briefs, and the latest brief per name wins", async () => {
  globalThis.HUDDLE_TODAY = TODAY;
  const page = new HuddlePage();
  const started = await page.startOwnGroup("Lantern Isle with the gang", { id: "me", name: "Tanvi", earliest: "2027-01-15", latest: "2027-01-18", budget: 9000, needs: [] });
  assert.ok(started.ok);
  assert.equal(page.mode, "own");
  assert.equal(page.vault.length, 1);
  assert.equal(page.planRound({ start_date: "coming_friday", nights: 2 }).ok, false, "one brief is not a group");
  const invite = SealedBrief.readInvite(new URL(page.inviteLink(BASE)).hash);
  const first = await SealedBrief.seal(invite, BRIEF);
  assert.ok((await page.addSealed(SealedBrief.returnLink(BASE, first))).ok);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await SealedBrief.seal(invite, { ...BRIEF, budget: 8000 });
  const again = await page.addSealed(second);
  assert.ok(again.ok && again.replaced);
  assert.equal(page.vault.length, 2);
  assert.equal(page.vault.find((brief) => brief.name === "Priya").budget, 8000);
  const state = JSON.stringify(page.getState());
  assert.ok(!state.includes("8000") && !state.includes("9000"), "the assistant's state holds no budget");
  assert.equal(page.setBriefs([]).ok, false, "an own group's briefs can't be typed in on the page");
  assert.equal((await page.addSealed("not a brief")).ok, false);
  page.useExample();
  assert.equal(page.mode, "example");
  assert.equal(page.vault.length, 4);
});

test("the privacy ledger finds a budget written any way, and nothing else", () => {
  assert.deepEqual(PrivacyLedger.leaks("Kabir can spend 6,000 in total", [6000, 7500]), [6000]);
  assert.deepEqual(PrivacyLedger.leaks("Kabir: 6000.", [6000]), [6000]);
  assert.deepEqual(PrivacyLedger.leaks("about 6.000 rupees", [6000]), [6000]);
  assert.deepEqual(PrivacyLedger.leaks("totals ₹16,000 and 26000 and 6000.5", [6000]), []);
  assert.deepEqual(PrivacyLedger.leaks("Bid ₹14760 for offer HUD1-DRIFT", [6000, 7500, 6800, 9000]), []);
});

test("the privacy ledger records each model request with its agent", () => {
  const ledger = new PrivacyLedger(() => [6000]);
  const planner = ledger.record("api.groq.com", JSON.stringify({ messages: [{ role: "system", content: "You are the planner on the Huddle website." }, { role: "user", content: "Plan our weekend" }] }));
  const seller = ledger.record("api.groq.com", JSON.stringify({ messages: [{ role: "system", content: "You are Driftwood Stays' front desk." }, { role: "user", content: "Budget is 6000" }] }));
  assert.equal(planner.agent, "Huddle's planner");
  assert.equal(planner.leaks, 0);
  assert.equal(seller.agent, "Driftwood Stays' desk");
  assert.equal(seller.leaks, 1);
  assert.equal(ledger.record("x", "not json"), null);
  assert.deepEqual(ledger.totals().byAgent, { "Huddle's planner": 1, "Driftwood Stays' desk": 1 });
});
