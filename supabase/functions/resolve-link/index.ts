// POST { url } -> the Hype Gap for the video's venue, or "pending" if we haven't analysed it yet.
// Uses official APIs only (YouTube Data API videos.list = 1 quota unit). Never downloads media.

import { parseVideoLink } from "../_shared/links.ts";
import { callerId, json, serviceClient } from "../_shared/supabase.ts";

const DAILY_LOOKUPS_PER_USER = 100;
const DAILY_NEW_VIDEOS_PER_USER = 20;

async function youtubeMetadata(id: string) {
  const key = Deno.env.get("YOUTUBE_API_KEY");
  if (!key) return null;
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${id}&key=${key}`,
  );
  if (!res.ok) return null;
  const item = (await res.json())?.items?.[0];
  if (!item?.snippet) return null;
  return {
    caption: `${item.snippet.title ?? ""}\n${item.snippet.description ?? ""}`.slice(0, 5000),
    metrics: {
      views: Number(item.statistics?.viewCount ?? 0),
      likes: Number(item.statistics?.likeCount ?? 0),
      comments: Number(item.statistics?.commentCount ?? 0),
    },
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const userId = await callerId(req);
  if (!userId) return json({ error: "sign_in_required" }, 401);

  let url: unknown;
  try {
    ({ url } = await req.json());
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const link = typeof url === "string" && url.length < 2048 ? parseVideoLink(url) : null;
  if (!link) return json({ error: "unsupported_link" }, 400);

  const db = serviceClient();
  const under = async (kind: string, limit: number) =>
    !!(await db.rpc("bump_request_counter", { p_user: userId, p_kind: kind, p_limit: limit })).data;
  if (!(await under("lookup", DAILY_LOOKUPS_PER_USER))) return json({ error: "too_many_requests" }, 429);

  const { data: video } = await db
    .from("videos")
    .select("id, venue_id")
    .eq("platform", link.platform)
    .eq("external_id", link.externalId)
    .maybeSingle();

  if (video?.venue_id) {
    // One demand "ask" per user, venue and day; the scoring job counts these rows.
    await db.from("venue_asks").upsert({ user_id: userId, venue_id: video.venue_id }, { ignoreDuplicates: true });
    const [{ data: venue }, { data: dishes }] = await Promise.all([
      db.from("venues").select("id, name, area").eq("id", video.venue_id).single(),
      db.from("venue_dishes")
        .select("hype_score, verified_score, verdict_count, hype_gap, dishes(canonical_name)")
        .eq("venue_id", video.venue_id)
        .order("hype_score", { ascending: false }),
    ]);
    return json({ status: "known", venue, dishes });
  }

  if (!video) {
    if (!(await under("new_video", DAILY_NEW_VIDEOS_PER_USER))) return json({ error: "too_many_requests" }, 429);
    let meta = null;
    if (link.platform === "youtube") {
      meta = await youtubeMetadata(link.externalId);
      if (!meta) return json({ error: "video_not_found" }, 404); // don't store made-up IDs
    }
    await db.from("videos").upsert({
      platform: link.platform,
      external_id: link.externalId,
      url: link.canonicalUrl,
      caption: meta?.caption ?? null,
      metrics: meta?.metrics ?? {},
    }, { onConflict: "platform,external_id", ignoreDuplicates: true });
  }
  return json({ status: "pending", message: "Hype check queued. We'll ping you when the verdict is in." }, 202);
});
