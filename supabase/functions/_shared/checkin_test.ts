import { assertEquals } from "@std/assert";
import { type CheckInFacts, evaluateCheckIn, merchantMatches, nameMatch } from "./checkin.ts";

const now = new Date("2026-12-21T09:00:00Z");
const base: CheckInFacts = {
  distanceM: 40,
  capturedAt: new Date("2026-12-21T08:55:00Z"),
  now,
  receiptTime: new Date("2026-12-21T08:30:00Z"),
  proofMethod: "receipt",
  venueName: "Shah Ghouse Hotel & Restaurant",
  venueGstin: null,
  receiptMerchant: "SHAH GHOUSE HOTEL TOLICHOWKI",
  receiptGstin: null,
  visitsToday: 0,
  verdicts: [{ dishId: "d1", label: "worth_it" }],
};

Deno.test("happy path", () => assertEquals(evaluateCheckIn(base), { ok: true, reasons: [] }));

Deno.test("GSTIN match works even when the name is unreadable", () => {
  const r = evaluateCheckIn({
    ...base,
    receiptMerchant: null,
    venueGstin: "36ABCDE1234F1Z5",
    receiptGstin: "36ABCDE1234F1Z5",
  });
  assertEquals(r.ok, true);
});

Deno.test("rejects far away, stale receipt, wrong merchant, bad labels", () => {
  const r = evaluateCheckIn({
    ...base,
    distanceM: 900,
    receiptTime: new Date("2026-12-19T08:30:00Z"),
    receiptMerchant: "Some Other Bakery",
    verdicts: [{ dishId: "d1", label: "amazing" }, { dishId: "d1", label: "worth_it" }],
  });
  assertEquals(r.ok, false);
  for (
    const reason of ["too_far_from_venue", "receipt_time_mismatch", "merchant_mismatch", "bad_label", "duplicate_dish"]
  ) {
    assertEquals(r.reasons.includes(reason), true, reason);
  }
});

Deno.test("NaN distance is rejected", () => {
  assertEquals(evaluateCheckIn({ ...base, distanceM: NaN }).reasons.includes("too_far_from_venue"), true);
});

Deno.test("daily limit", () => {
  assertEquals(evaluateCheckIn({ ...base, visitsToday: 5 }).reasons, ["daily_limit_reached"]);
});

Deno.test("name match ignores filler words", () => {
  assertEquals(nameMatch("Cafe Niloufer", "NILOUFER CAFE LAKDIKAPUL"), 1);
  assertEquals(nameMatch("Pista House", "Paradise Biryani") < 0.6, true);
});

Deno.test("one-word venue names need the full name", () => {
  assertEquals(merchantMatches("Grand Hotel", "GRAND HOTEL ABIDS"), true);
  assertEquals(merchantMatches("Grand Hotel", "Grand Bakery"), false);
  assertEquals(merchantMatches("Cafe 555", "Hotel 555 Restaurant"), false);
  assertEquals(merchantMatches("Cafe 555", "CAFE 555 MASAB TANK"), true);
});
