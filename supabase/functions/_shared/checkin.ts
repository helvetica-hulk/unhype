// Pure check-in rules, kept free of I/O so they can be unit tested.

export const MAX_DISTANCE_M = 150; // 100 m pin radius + GPS error allowance
export const MAX_UPLOAD_DELAY_MS = 6 * 3600e3; // offline phones may upload late
export const RECEIPT_BEFORE_MS = 6 * 3600e3; // receipt printed up to 6 h before the photo
export const RECEIPT_AFTER_MS = 15 * 60e3; // allow small clock drift
export const MAX_DISHES_PER_VISIT = 10;
export const MAX_VISITS_PER_DAY = 5;

export const LABELS = ["worth_it", "overhyped", "hidden_gem"] as const;
export type Label = (typeof LABELS)[number];

export interface CheckInFacts {
  distanceM: number;
  capturedAt: Date;
  now: Date;
  receiptTime: Date | null;
  proofMethod: "receipt" | "upi";
  venueName: string;
  venueGstin: string | null;
  receiptMerchant: string | null;
  receiptGstin: string | null;
  visitsToday: number;
  verdicts: Array<{ dishId: string; label: string; note?: string }>;
}

export interface CheckInResult {
  ok: boolean;
  reasons: string[];
}

function tokens(s: string): Set<string> {
  return new Set(
    s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)
      .filter((t) => t.length > 1 && !["the", "hotel", "restaurant", "cafe", "pvt", "ltd", "and"].includes(t)),
  );
}

/** Share of the venue's name tokens found in the merchant text (0-1). */
export function nameMatch(venueName: string, merchant: string): number {
  const v = tokens(venueName);
  if (v.size === 0) return 0;
  const m = tokens(merchant);
  let hit = 0;
  for (const t of v) if (m.has(t)) hit++;
  return hit / v.size;
}

function squash(s: string): string {
  return s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Multi-word names: 60% of the distinctive words must appear.
 * One-word names ("Grand Hotel" -> "grand"): the full name must appear, to avoid generic matches.
 */
export function merchantMatches(venueName: string, merchant: string): boolean {
  if (tokens(venueName).size >= 2) return nameMatch(venueName, merchant) >= 0.6;
  return ` ${squash(merchant)} `.includes(` ${squash(venueName)} `);
}

export function evaluateCheckIn(f: CheckInFacts): CheckInResult {
  const reasons: string[] = [];

  if (!(f.distanceM <= MAX_DISTANCE_M)) reasons.push("too_far_from_venue");

  const delay = f.now.getTime() - f.capturedAt.getTime();
  if (delay < -RECEIPT_AFTER_MS || delay > MAX_UPLOAD_DELAY_MS) reasons.push("photo_time_out_of_range");

  if (!f.receiptTime) {
    reasons.push("receipt_time_unreadable");
  } else {
    const d = f.capturedAt.getTime() - f.receiptTime.getTime();
    if (d < -RECEIPT_AFTER_MS || d > RECEIPT_BEFORE_MS) reasons.push("receipt_time_mismatch");
  }

  const gstinOk = !!f.venueGstin && !!f.receiptGstin && f.venueGstin === f.receiptGstin;
  const nameOk = !!f.receiptMerchant && merchantMatches(f.venueName, f.receiptMerchant);
  if (!gstinOk && !nameOk) reasons.push("merchant_mismatch");

  if (f.visitsToday >= MAX_VISITS_PER_DAY) reasons.push("daily_limit_reached");

  if (f.verdicts.length === 0) reasons.push("no_verdicts");
  if (f.verdicts.length > MAX_DISHES_PER_VISIT) reasons.push("too_many_verdicts");
  const seen = new Set<string>();
  for (const v of f.verdicts) {
    if (!(LABELS as readonly string[]).includes(v.label)) reasons.push("bad_label");
    if (seen.has(v.dishId)) reasons.push("duplicate_dish");
    seen.add(v.dishId);
    if (v.note && v.note.length > 280) reasons.push("note_too_long");
  }

  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}
