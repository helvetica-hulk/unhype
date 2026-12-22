// POST a check-in: GPS + receipt/UPI facts read on the phone + per-dish verdicts.
// The raw photo never reaches the server. All checks run here; the database
// function record_check_in writes the visit and verdicts in one transaction.
//
// Anti-fraud layers: server-side distance, receipt time and merchant/GSTIN checks,
// a server-computed receipt key (tombstoned), per-user and per-venue limits
// enforced under a lock, new accounts start as "pending", and device attestation
// (Play Integrity) is to be added by the mobile workstream before public launch.

import { evaluateCheckIn } from "../_shared/checkin.ts";
import { parseIndiaTime, receiptKey } from "../_shared/receipt.ts";
import { extractGstin, redactReceiptText } from "../_shared/redact.ts";
import { callerId, json, serviceClient } from "../_shared/supabase.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 20_000;

interface Verdict {
  dish_id: string;
  label: string;
  note?: string;
}

function isVerdict(v: unknown): v is Verdict {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.dish_id === "string" && UUID.test(o.dish_id) && typeof o.label === "string" &&
    (o.note === undefined || o.note === null || (typeof o.note === "string" && o.note.length <= 280));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const userId = await callerId(req);
  if (!userId) return json({ error: "sign_in_required" }, 401);

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "too_large" }, 413);
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  const { venue_id, lat, lng, proof_method, proof_fingerprint, proof_text, receipt_merchant, verdicts } = b;
  if (
    typeof venue_id !== "string" || !UUID.test(venue_id) ||
    typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
    typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
    (proof_method !== "receipt" && proof_method !== "upi") ||
    typeof proof_fingerprint !== "string" || proof_fingerprint.length < 8 || proof_fingerprint.length > 128 ||
    typeof proof_text !== "string" || proof_text.length > 10_000 ||
    !(receipt_merchant === null || receipt_merchant === undefined ||
      (typeof receipt_merchant === "string" && receipt_merchant.length <= 200)) ||
    !Array.isArray(verdicts) || !verdicts.every(isVerdict)
  ) return json({ error: "bad_request" }, 400);

  const capturedAt = parseIndiaTime(b.captured_at);
  const receiptTime = parseIndiaTime(b.receipt_time);
  if (!capturedAt) return json({ error: "bad_request" }, 400);

  const db = serviceClient();
  if (!(await db.rpc("bump_request_counter", { p_user: userId, p_kind: "check_in", p_limit: 30 })).data) {
    return json({ error: "too_many_requests" }, 429);
  }

  const [{ data: venue }, { data: distance }] = await Promise.all([
    db.from("venues").select("id, name, gstin").eq("id", venue_id).eq("status", "active").maybeSingle(),
    db.rpc("venue_distance_m", { venue: venue_id, lat, lng }),
  ]);
  if (!venue) return json({ error: "unknown_venue" }, 404);

  const text = redactReceiptText(proof_text);
  const merchant = typeof receipt_merchant === "string" ? redactReceiptText(receipt_merchant) : null;
  const result = evaluateCheckIn({
    distanceM: typeof distance === "number" ? distance : NaN,
    capturedAt,
    now: new Date(),
    receiptTime,
    proofMethod: proof_method,
    venueName: venue.name,
    venueGstin: venue.gstin,
    receiptMerchant: merchant,
    receiptGstin: extractGstin(text),
    visitsToday: 0, // enforced under a lock in record_check_in
    verdicts: verdicts.map((v) => ({ dishId: v.dish_id, label: v.label, note: v.note ?? undefined })),
  });

  if (!result.ok || !receiptTime) {
    await db.from("checkin_rejections").insert({ user_id: userId, venue_id: venue.id, reasons: result.reasons });
    return json({ status: "rejected", reasons: result.reasons }, 422);
  }

  const { data, error } = await db.rpc("record_check_in", {
    p_user: userId,
    p_venue: venue.id,
    p_lat: lat,
    p_lng: lng,
    p_visited_at: capturedAt.toISOString(),
    p_method: proof_method,
    p_fingerprint: proof_fingerprint,
    p_receipt_key: await receiptKey(venue.id, receiptTime, text),
    p_fields: { text, merchant, receipt_time: receiptTime.toISOString() },
    p_verdicts: verdicts.map((v) => ({ dish_id: v.dish_id, label: v.label, note: v.note ?? "" })),
  });

  if (error) {
    // e.g. a dish id that doesn't exist: the whole transaction rolled back, nothing was saved.
    return json(
      { error: error.code === "23503" ? "unknown_dish" : "server_error" },
      error.code === "23503" ? 400 : 500,
    );
  }
  if (data?.error) {
    const status = data.error === "receipt_already_used" ? 409 : 429;
    return json({ error: data.error }, status);
  }
  return json({ status: data.status, visit_id: data.visit_id });
});
