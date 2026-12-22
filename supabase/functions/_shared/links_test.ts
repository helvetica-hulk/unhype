import { assertEquals } from "@std/assert";
import { parseVideoLink } from "./links.ts";

Deno.test("instagram reel links", () => {
  for (
    const u of [
      "https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=abc",
      "https://instagram.com/reels/C1a2B3c4D5e",
      "https://www.instagram.com/foodie_hyd/reel/C1a2B3c4D5e/",
    ]
  ) {
    assertEquals(parseVideoLink(u)?.externalId, "C1a2B3c4D5e", u);
    assertEquals(parseVideoLink(u)?.platform, "instagram");
  }
});

Deno.test("youtube shorts, watch and short links", () => {
  for (
    const u of [
      "https://youtube.com/shorts/dQw4w9WgXcQ?si=xyz",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ",
    ]
  ) assertEquals(parseVideoLink(u)?.externalId, "dQw4w9WgXcQ", u);
});

Deno.test("threads posts", () => {
  const p = parseVideoLink("https://www.threads.net/@hydfoodie/post/DAbc123xyz9");
  assertEquals(p?.platform, "threads");
  assertEquals(p?.externalId, "DAbc123xyz9");
});

Deno.test("rejects look-alike hosts and junk", () => {
  for (
    const u of [
      "https://evil-instagram.com/reel/C1a2B3c4D5e",
      "https://instagram.com.evil.io/reel/C1a2B3c4D5e",
      "javascript:alert(1)",
      "not a url",
      "https://www.instagram.com/foodie_hyd/",
      "https://youtube.com/watch?v=short",
    ]
  ) assertEquals(parseVideoLink(u), null, u);
});
