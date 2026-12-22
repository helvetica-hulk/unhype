import { assertEquals, assertNotEquals } from "@std/assert";
import { parseIndiaTime, receiptKey } from "./receipt.ts";

Deno.test("same receipt, different photo text noise -> same key", async () => {
  const t = new Date("2026-12-21T08:12:30Z");
  const a = await receiptKey("v1", t, "SHAH GHOUSE\nGSTIN 36ABCDE1234F1Z5\nTotal 640.00");
  const b = await receiptKey(
    "v1",
    new Date("2026-12-21T08:12:05Z"),
    "SHAH GH0USE (blurry)\n36ABCDE1234F1Z5\nGrand total 640",
  );
  assertEquals(a, b);
});

Deno.test("different total -> different key", async () => {
  const t = new Date("2026-12-21T08:12:00Z");
  assertNotEquals(await receiptKey("v1", t, "Total 640"), await receiptKey("v1", t, "Total 650"));
});

Deno.test("India time without offset", () => {
  assertEquals(parseIndiaTime("2026-12-21T13:42")?.toISOString(), "2026-12-21T08:12:00.000Z");
  assertEquals(parseIndiaTime("2026-12-21T08:12:00Z")?.toISOString(), "2026-12-21T08:12:00.000Z");
  assertEquals(parseIndiaTime("nonsense"), null);
  assertEquals(parseIndiaTime(42), null);
});
