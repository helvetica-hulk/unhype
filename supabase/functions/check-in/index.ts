// POST a check-in: GPS + receipt/UPI facts read on the phone + per-dish verdicts.
// The raw photo never reaches the server. All checks run here, with the service role.

import { evaluateCheckIn } from "../_shared/checkin.ts";
import { extractGstin, redactReceiptText } from "../_shared/redact.ts";
import { callerId, json, serviceClient } from "../_shared/supabase.ts";

interface Body {
  venue_id: string;
  lat: number;
  lng: number;
  captured_at: string;
  proof_method: "receipt" | "upi";
  proof_fingerprint: string;
  proof_text: string; // already redacted on the phone; redacted again here
  receipt_time: string | null;
  receipt_merchant: string | null;
  verdicts: Array<{ dish_id: string; label: string; note?: string }>;
}

const UUID = /^[0-9a-f-]{36}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const userId = await callerId(req);
  if (!userId) return json({ error: "sign_in_required" }, 401);

  let b: Body;
  try {
    b = await req.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  if (
    !UUID.test(b.venue_id ?? "") || !Number.isFinite(b.lat) || !Number.isFinite(b.lng) ||
    !["receipt", "upi"].includes(b.proof_method) || typeof b.proof_fingerprint !== "string" ||
    b.proof_fingerprint.length < 8 || b.proof_fingerprint.length > 128 ||
    typeof b.proof_text !== "string" || b.proof_text.length > 10_000 ||
    !Array.isArray(b.verdicts) || !b.verdicts.every((v) => UUID.test(v?.dish_id ?? ""))
  ) return json({ error: "bad_request" }, 400);

  const db = serviceClient();
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const [{ data: venue }, { data: distance }, { count: visitsToday }] = await Promise.all([
    db.from("venues").select("id, name, gstin").eq("id", b.venue_id).eq("status", "active").maybeSingle(),
    db.rpc("venue_distance_m", { venue: b.venue_id, lat: b.lat, lng: b.lng }),
    db.from("visits").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", since),
  ]);
  if (!venue) return json({ error: "unknown_venue" }, 404);

  const text = redactReceiptText(b.proof_text);
  const capturedAt = new Date(b.captured_at);
  const receiptTime = b.receipt_time ? new Date(b.receipt_time) : null;
  const result = evaluateCheckIn({
    distanceM: typeof distance === "number" ? distance : NaN,
    capturedAt,
    now: new Date(),
    receiptTime: receiptTime && !isNaN(receiptTime.getTime()) ? receiptTime : null,
    proofMethod: b.proof_method,
    venueName: venue.name,
    venueGstin: venue.gstin,
    receiptMerchant: b.receipt_merchant ? redactReceiptText(b.receipt_merchant) : null,
    receiptGstin: extractGstin(text),
    visitsToday: visitsToday ?? 0,
    verdicts: b.verdicts.map((v) => ({ dishId: v.dish_id, label: v.label, note: v.note })),
  });
  if (isNaN(capturedAt.getTime())) result.reasons.push("photo_time_out_of_range");
  const ok = result.ok && !isNaN(capturedAt.getTime());

  const { data: visit, error } = await db.from("visits").insert({
    user_id: userId,
    venue_id: venue.id,
    location: `SRID=4326;POINT(${b.lng} ${b.lat})`,
    visited_at: isNaN(capturedAt.getTime()) ? new Date().toISOString() : capturedAt.toISOString(),
    proof_method: b.proof_method,
    proof_fingerprint: b.proof_fingerprint,
    proof_fields: { text, merchant: b.receipt_merchant, receipt_time: b.receipt_time, reasons: result.reasons },
    status: ok ? "verified" : "rejected",
  }).select("id").single();

  if (error?.code === "23505") return json({ error: "receipt_already_used" }, 409);
  if (error || !visit) return json({ error: "server_error" }, 500);

  if (!ok) return json({ status: "rejected", reasons: result.reasons }, 422);

  const { error: vErr } = await db.from("verdicts").insert(
    b.verdicts.map((v) => ({
      visit_id: visit.id,
      user_id: userId,
      dish_id: v.dish_id,
      label: v.label,
      note: v.note?.slice(0, 280) ?? null,
      moderation: v.note ? "pending" : "approved",
    })),
  );
  if (vErr) return json({ error: "server_error" }, 500);

  return json({ status: "verified", visit_id: visit.id });
});
