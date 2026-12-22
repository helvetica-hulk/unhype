// Server-side receipt key: the same physical receipt always produces the same key,
// whatever photo or client fingerprint is sent. Stored as a tombstone so a receipt
// can't be reused even after the visit is deleted.

import { extractGstin, extractTotal } from "./redact.ts";

export async function receiptKey(venueId: string, receiptTime: Date, text: string): Promise<string> {
  const minute = new Date(Math.floor(receiptTime.getTime() / 60000) * 60000).toISOString();
  const total = extractTotal(text);
  const gstin = extractGstin(text) ?? "";
  const material = [venueId, gstin, minute, total ?? "", total === null ? digitsOnly(text) : ""].join("|");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function digitsOnly(text: string): string {
  return text.replace(/\D/g, "").slice(0, 200);
}

/** Parse an ISO time. Times without an offset are treated as India time (UTC+05:30). */
export function parseIndiaTime(value: unknown): Date | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value.trim());
  const d = new Date(hasOffset ? value : `${value.trim()}+05:30`);
  return isNaN(d.getTime()) ? null : d;
}
