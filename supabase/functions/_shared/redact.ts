// Strip personal data from receipt / UPI text before it is stored.
// Runs on the phone first and again on the server (defence in depth).
// Keeps what we need to verify a visit: merchant name, GSTIN, date/time, items, totals.

const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;

const PATTERNS: Array<[RegExp, string]> = [
  // emails and UPI IDs (name@bank)
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[id]"],
  // "card ending 4321", "last 4 digits: 4321"
  [/\b(?:ending|last\s*4(?:\s*digits)?)\s*(?:in|with|:|-)?\s*\d{4}\b/gi, "[card]"],
  // masked cards: XXXX XXXX 4321, **4321, xx4321, ••••4321
  [/(?:[Xx*•]{2,}[\s-]?)+\d{4}\b/g, "[card]"],
  // any run of 10+ digits, allowing spaces, dashes, brackets and a leading + between them:
  // phone numbers in any format, card numbers, Aadhaar, account numbers.
  // Dates (21/12/2026), times (13:42) and amounts (640.00) are not joined because / : . are not separators.
  [/\+?\(?\d(?:[\s\-()]*\d){9,}\)?/g, "[number]"],
];

export function redactReceiptText(text: string): string {
  // Protect GSTINs so the digit rule never touches them.
  const kept: string[] = [];
  let out = text.replace(/\uE000/g, "").replace(
    new RegExp(GSTIN.source, "g"),
    (m) => `\uE000${kept.push(m) - 1}\uE000`,
  );
  for (const [re, repl] of PATTERNS) out = out.replace(re, repl);
  return out.replace(/\uE000(\d+)\uE000/g, (_, i) => kept[Number(i)]);
}

export function extractGstin(text: string): string | null {
  return text.toUpperCase().match(GSTIN)?.[0] ?? null;
}

/** Largest amount on a line mentioning "total" / "amount", e.g. "Grand Total: 1,240.00" -> 1240. */
export function extractTotal(text: string): number | null {
  let best: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!/total|amount|amt|net/i.test(line)) continue;
    for (const m of line.matchAll(/(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g)) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(n) && (best === null || n > best)) best = n;
    }
  }
  return best;
}
