import { assertEquals, assertStringIncludes } from "@std/assert";
import { extractGstin, extractTotal, redactReceiptText } from "./redact.ts";

const receipt = `SHAH GHOUSE HOTEL
GSTIN: 36ABCDE1234F1Z5
Ph: +91 98480 12345
Date 21/12/2026 13:42
Haleem x2  640.00
Card XXXX XXXX XXXX 4321
Paid via UPI to ujjwal.v@okhdfc
Card no 4111 1111 1111 1111
Call 040-23456789`;

Deno.test("removes phone, card and UPI id; keeps merchant, GSTIN, items", () => {
  const out = redactReceiptText(receipt);
  for (const secret of ["98480", "4321", "4111", "ujjwal.v@okhdfc"]) {
    assertEquals(out.includes(secret), false, secret);
  }
  assertStringIncludes(out, "SHAH GHOUSE HOTEL");
  assertStringIncludes(out, "36ABCDE1234F1Z5");
  assertStringIncludes(out, "Haleem x2  640.00");
  assertStringIncludes(out, "21/12/2026 13:42");
});

Deno.test("extracts GSTIN", () => {
  assertEquals(extractGstin(receipt), "36ABCDE1234F1Z5");
  assertEquals(extractGstin("no tax id here"), null);
});

Deno.test("redacts phone and card formats found in review", () => {
  for (
    const s of [
      "98480-123-45",
      "+91-9848 012 345",
      "9848 012345",
      "+91 (984) 801-2345",
      "Card **4321",
      "VISA xx4321",
      "Card ending 4321",
      "Aadhaar 1234 5678 9012",
    ]
  ) {
    const out = redactReceiptText(s);
    assertEquals(/\d{4}/.test(out.replace(/Aadhaar|VISA|Card/g, "")), false, `${s} -> ${out}`);
  }
});

Deno.test("keeps dates, times, amounts and GSTIN digits", () => {
  const s = "GSTIN 36ABCDE1234F1Z5 Date 21/12/2026 13:42 Total 1,240.00 Qty 2";
  assertEquals(redactReceiptText(s), s);
});

Deno.test("extracts total", () => {
  assertEquals(extractTotal("Haleem 320.00\nGrand Total: 1,240.00\nCash 1500"), 1240);
  assertEquals(extractTotal("no money words"), null);
});
