// HUD1 offer codes: write, read, check and find.
import assert from "node:assert/strict";
import test from "node:test";
import { OfferCode } from "./helpers.mjs";

test("a code round-trips every term and the total", () => {
  const code = OfferCode.encode({ seller: "DRIFT", terms: ["20270116", "2N", "SV1GT1"], status: "A", total: 14760 });
  const offer = OfferCode.decode(code);
  assert.equal(offer.ok, true);
  assert.equal(offer.kind, "stay");
  assert.deepEqual(offer.terms, { checkin: "2027-01-16", nights: 2, rooms: { SV: 1, GT: 1, BK: 0 } });
  assert.equal(offer.status, "A");
  assert.equal(offer.total, 14760);
});

test("ferry and rental codes read their own terms", () => {
  const ferry = OfferCode.decode(OfferCode.encode({ seller: "FERRY", terms: ["20270116T0830", "20270118T1600", "4P"], status: "Q", total: 5600 }));
  assert.deepEqual(ferry.terms, { outDate: "2027-01-16", outTime: "08:30", backDate: "2027-01-18", backTime: "16:00", passengers: 4 });
  const wheels = OfferCode.decode(OfferCode.encode({ seller: "SPRITE", terms: ["20270116", "2D", "S2E1"], status: "C", total: 3570 }));
  assert.deepEqual(wheels.terms, { start: "2027-01-16", days: 2, vehicles: { S: 2, E: 1 } });
});

test("changing any character of a code fails its check", () => {
  const code = OfferCode.encode({ seller: "DRIFT", terms: ["20270116", "2N", "SV1GT1"], status: "Q", total: 15910 });
  for (const changed of [code.replace("15910", "15900"), code.replace("SV1GT1", "SV2GT0"), code.replace("Q15910", "A15910"), code.replace("20270116", "20270117")]) {
    const offer = OfferCode.decode(changed);
    assert.equal(offer.ok, false, changed);
    assert.match(offer.reason, /fails its check/);
  }
});

test("malformed codes are refused with a reason", () => {
  for (const text of ["", "hello", "HUD1-NOPE-1-2-3-Q1-ABCD", "HUD2-DRIFT-20270116-2N-SV1-Q1-ABCD", 42]) {
    assert.equal(OfferCode.decode(text).ok, false, String(text));
  }
  const bad = OfferCode.encode({ seller: "DRIFT", terms: ["20270230", "2N", "SV1"], status: "Q", total: 1 });
  assert.equal(OfferCode.decode(bad).ok, false, "an impossible date is refused");
});

test("codes are found in a seller's reply, in any case, once each", () => {
  const code = OfferCode.encode({ seller: "FERRY", terms: ["20270116T0830", "20270118T1600", "4P"], status: "Q", total: 5600 });
  const reply = `Here you go: **${code.toLowerCase()}** (total ₹5,600). Again: ${code}.`;
  assert.deepEqual(OfferCode.findAll(reply), [code]);
  assert.equal(OfferCode.decode(code.toLowerCase()).ok, true);
});
