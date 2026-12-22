// Strip personal data from receipt / UPI text before it is stored.
// Runs on the phone first and again on the server (defence in depth).
// Keeps what we need to verify a visit: merchant name, GSTIN, time, items, totals.

const PATTERNS: Array<[RegExp, string]> = [
  // emails and UPI IDs (name@bank)
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[id]"],
  // card numbers, full or partly masked (e.g. XXXX XXXX XXXX 1234, **** 1234)
  [/(?:[Xx*•]{4}[\s-]?){1,3}\d{4}\b/g, "[card]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[card]"],
  // Indian mobile numbers, with or without +91 / 0 prefix
  [/(?:\+?91[\s-]?|\b0)?[6-9]\d{4}[\s-]?\d{5}\b/g, "[phone]"],
];

export function redactReceiptText(text: string): string {
  let out = text;
  for (const [re, repl] of PATTERNS) out = out.replace(re, repl);
  return out;
}

const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;

export function extractGstin(text: string): string | null {
  return text.toUpperCase().match(GSTIN)?.[0] ?? null;
}
