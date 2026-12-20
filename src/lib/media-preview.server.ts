import { sanitizeDirectMediaUrl, socialPlatform } from "./direct-media";
import { extractPinterestPinMedia } from "./pinterest.server";

export type MediaPreview = {
  platform: string;
  title: string;
  author: string;
  thumbnail: string | null;
} | null;

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
}

export type InstagramCarouselItem = {
  url: string;
  kind: "photo" | "video";
};

function decodeInstagramJsonUrl(value: string): string {
  return value
    .replace(/\\u0026/gi, "&")
    .replace(/\\u003d/gi, "=")
    .replace(/\\u0025/gi, "%")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&");
}

/**
 * Instagram's embed HTML may include the individual GraphSidecar media URLs.
 * This is a best-effort fallback for cases where the resolver returns only
 * the carousel cover or fails to produce a picker.
 */
export async function fetchInstagramCarouselItems(
  cleanUrl: string,
  request: typeof fetch = fetch,
): Promise<InstagramCarouselItem[]> {
  try {
    const match = new URL(cleanUrl).pathname.match(/^\/(p|reel|reels)\/([\w-]+)\/?$/);
    if (!match) return [];
    const embedUrl = \`https://www.instagram.com/\${match[1]}/\${match[2]}/embed/captioned/\`;
    const response = await request(embedUrl, {
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    if (!response.ok) return [];
    const html = await response.text();
    const found: InstagramCarouselItem[] = [];
    const add = (raw: string, kind: "photo" | "video") => {
      const decoded = decodeInstagramJsonUrl(raw);
      try {
        const parsed = new URL(decoded);
        const host = parsed.hostname.toLowerCase();
        if (
          parsed.protocol !== "https:" ||
          !(host.endsWith(".cdninstagram.com") || host.endsWith(".fbcdn.net")) ||
          parsed.username ||
          parsed.password
        ) return;
        if (!found.some((item) => item.url === parsed.href)) {
          found.push({ url: parsed.href, kind });
        }
      } catch {
        // Ignore malformed or non-URL values in Instagram's embed payload.
      }
    };

    for (const match of html.matchAll(/"display_url"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
      add(match[1], "photo");
    }
    for (const match of html.matchAll(/"video_url"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
      add(match[1], "video");
    }
    return found.slice(0, 20);
  } catch {
    return [];
  }
}

async function fetchInstagramPreview(
  cleanUrl: string,
  request: typeof fetch,
): Promise<MediaPreview> {
  const fallback = {
    platform: "Instagram",
    title: "Post do Instagram",
    author: "",
    thumbnail: null,
  };
  try {
    const match = new URL(cleanUrl).pathname.match(/^\/(reel|reels|p)\/([\w-]+)\/?$/);
    if (!match) return fallback;
    const embedUrl = `https://www.instagram.com/${match[1]}/${match[2]}/embed/captioned/`;
    const response = await request(embedUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    if (!response.ok) return fallback;
    const html = await response.text();
    const rawThumb =
      html.match(/EmbeddedMediaImage[^>]+src="([^"]+)"/)?.[1] ||
      html.match(/property="og:image"\s+content="([^"]+)"/)?.[1];
    const decodedThumb = rawThumb ? decodeHtmlEntities(rawThumb) : "";
    const thumbnail = decodedThumb.startsWith("https://") ? decodedThumb : null;

    const rawAuthor = html.match(/class="UsernameText"[^>]*>([^<]+)</)?.[1];
    const author = rawAuthor ? decodeHtmlEntities(rawAuthor).trim().slice(0, 120) : "";

    const rawCaptionHtml = html.match(/class="Caption"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    let title = "";
    if (rawCaptionHtml) {
      const cleanedHtml = rawCaptionHtml
        .replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, "")
        .replace(/<span[^>]*class="CaptionComments"[^>]*>[\s\S]*?<\/span>/i, "");
      title = decodeHtmlEntities(cleanedHtml.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300);
    }
    if (!title) {
      title = match[1] === "p" ? "Post do Instagram" : "Reel do Instagram";
    }

    return { platform: "Instagram", title, author, thumbnail };
  } catch {
    return fallback;
  }
}

async function fetchTikTokPreview(cleanUrl: string, request: typeof fetch): Promise<MediaPreview> {
  const fallback = { platform: "TikTok", title: "Vídeo do TikTok", author: "", thumbnail: null };
  let title = "";
  let author = "";
  let thumbnail: string | null = null;

  try {
    const oembedRes = await request(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(cleanUrl)}`,
      {
        signal: AbortSignal.timeout(8000),
      },
    );
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (typeof data.title === "string" && data.title.trim()) {
        title = data.title.trim().slice(0, 300);
      }
      if (typeof data.author_name === "string" && data.author_name.trim()) {
        author = data.author_name.trim().slice(0, 120);
      }
      if (typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")) {
        thumbnail = data.thumbnail_url;
      }
    }
  } catch {
    /* Try HTML fallback below when oEmbed omits fields or fails. */
  }

  if (thumbnail && title) {
    return { platform: "TikTok", title, author, thumbnail };
  }

  try {
    const pageRes = await request(cleanUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const universalMatch = html.match(
        /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/,
      );
      if (universalMatch?.[1]) {
        try {
          const parsed = JSON.parse(universalMatch[1]) as {
            __DEFAULT_SCOPE__?: {
              "webapp.video-detail"?: {
                itemInfo?: {
                  itemStruct?: {
                    desc?: string;
                    author?: { nickname?: string; uniqueId?: string };
                    video?: { cover?: string; originCover?: string; dynamicCover?: string };
                  };
                };
              };
            };
          };
          const item = parsed.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
          if (!title && typeof item?.desc === "string" && item.desc.trim()) {
            title = item.desc.trim().slice(0, 300);
          }
          if (!author) {
            const name = item?.author?.nickname || item?.author?.uniqueId;
            if (typeof name === "string" && name.trim()) {
              author = name.trim().slice(0, 120);
            }
          }
          if (!thumbnail) {
            const cover =
              item?.video?.cover || item?.video?.originCover || item?.video?.dynamicCover;
            if (typeof cover === "string" && cover.startsWith("https://")) {
              thumbnail = cover;
            }
          }
        } catch {
          /* Ignore malformed hydration JSON and try Open Graph fallback. */
        }
      }

      if (!thumbnail) {
        const ogImage = html.match(/property="og:image"\s+content="([^"]+)"/)?.[1];
        const decoded = ogImage ? decodeHtmlEntities(ogImage) : "";
        if (decoded.startsWith("https://")) thumbnail = decoded;
      }
      if (!title) {
        const ogTitle = html.match(/property="og:title"\s+content="([^"]+)"/)?.[1];
        if (ogTitle) title = decodeHtmlEntities(ogTitle).trim().slice(0, 300);
      }
    }
  } catch {
    /* Return best available metadata below. */
  }

  return {
    platform: "TikTok",
    title: title || fallback.title,
    author,
    thumbnail,
  };
}

export async function fetchMediaPreview(
  url: string,
  request: typeof fetch = fetch,
): Promise<MediaPreview> {
  const cleanUrl = sanitizeDirectMediaUrl(url);
  const platform = socialPlatform(cleanUrl);
  if (!platform) return null;
  if (platform === "Instagram") return fetchInstagramPreview(cleanUrl, request);
  if (platform === "TikTok") return fetchTikTokPreview(cleanUrl, request);
  if (platform === "Pinterest") {
    const pin = await extractPinterestPinMedia(cleanUrl, request);
    if (pin) {
      return {
        platform: "Pinterest",
        title: pin.title,
        author: pin.author,
        thumbnail: pin.thumbnail,
      };
    }
    return { platform: "Pinterest", title: "Pin do Pinterest", author: "", thumbnail: null };
  }
  if (platform !== "YouTube")
    return { platform, title: `Mídia do ${platform}`, author: "", thumbnail: null };
  const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(cleanUrl)}`;
  try {
    const response = await request(endpoint, { signal: AbortSignal.timeout(8000) });
    if (!response.ok)
      return { platform, title: `Vídeo do ${platform}`, author: "", thumbnail: null };
    const data = (await response.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    const thumb =
      typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")
        ? data.thumbnail_url
        : null;
    return {
      platform,
      title: String(data.title || `Vídeo do ${platform}`).slice(0, 300),
      author: String(data.author_name || "").slice(0, 120),
      thumbnail: thumb,
    };
  } catch {
    return { platform, title: `Vídeo do ${platform}`, author: "", thumbnail: null };
  }
}
