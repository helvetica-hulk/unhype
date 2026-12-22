// Parse a shared video link into { platform, externalId }.
// Only exact platform domains (or their subdomains) are accepted, so
// look-alike hosts such as "evil-instagram.com" are rejected.

export type Platform = "instagram" | "youtube" | "threads";

export interface ParsedLink {
  platform: Platform;
  externalId: string;
  canonicalUrl: string;
}

const ID = /^[A-Za-z0-9_-]{5,64}$/;

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function parseVideoLink(input: string): ParsedLink | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);

  if (hostIs(host, "instagram.com")) {
    // /reel/{id}, /reels/{id}, /p/{id}, /tv/{id}, optionally prefixed by /{username}/
    const i = parts.findIndex((p) => ["reel", "reels", "p", "tv"].includes(p));
    const id = i >= 0 ? parts[i + 1] : undefined;
    if (id && ID.test(id)) {
      return { platform: "instagram", externalId: id, canonicalUrl: `https://www.instagram.com/reel/${id}/` };
    }
    return null;
  }

  if (hostIs(host, "youtube.com") || host === "youtu.be") {
    let id: string | null | undefined = null;
    if (host === "youtu.be") id = parts[0];
    else if (parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") id = parts[1];
    else if (parts[0] === "watch") id = url.searchParams.get("v");
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
      return { platform: "youtube", externalId: id, canonicalUrl: `https://www.youtube.com/watch?v=${id}` };
    }
    return null;
  }

  if (hostIs(host, "threads.net") || hostIs(host, "threads.com")) {
    // /@user/post/{id}
    const i = parts.indexOf("post");
    const id = i >= 0 ? parts[i + 1] : undefined;
    const user = parts[0]?.startsWith("@") ? parts[0] : undefined;
    if (id && user && ID.test(id)) {
      return { platform: "threads", externalId: id, canonicalUrl: `https://www.threads.com/${user}/post/${id}` };
    }
    return null;
  }

  return null;
}
