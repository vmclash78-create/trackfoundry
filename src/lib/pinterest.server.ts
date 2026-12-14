import type { ResolvedMediaItem } from "./direct-media";

export type PinterestPinMedia = {
  pinId: string;
  title: string;
  author: string;
  thumbnail: string | null;
  images: string[];
  videos: string[];
};

const BROWSER_HEADERS = {
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
};

function isSafePinterestHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "pin.it" || /^(?:www\.|[a-z]{2}\.)?pinterest\.(?:com|com\.br)$/.test(host);
}

function isSafePinimgUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      /^(?:[a-z0-9-]+\.)?pinimg\.com$/i.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function normalizePinterestUrl(rawUrl: string): { canonicalUrl: string; pinId: string } | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || !isSafePinterestHost(parsed.hostname)) return null;
    const match = parsed.pathname.match(/^\/pin\/([\w-]+)/);
    if (!match?.[1]) return null;
    const pinId = match[1];
    return { pinId, canonicalUrl: `https://www.pinterest.com/pin/${pinId}/` };
  } catch {
    return null;
  }
}

async function resolveShortPinterestUrl(rawUrl: string, request: typeof fetch): Promise<string> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.toLowerCase() !== "pin.it") return rawUrl;
    const response = await request(rawUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: BROWSER_HEADERS,
    });
    if (response.url && isSafePinterestHost(new URL(response.url).hostname)) {
      return response.url;
    }
  } catch {
    /* keep original URL */
  }
  return rawUrl;
}

type PwsPin = {
  grid_title?: string;
  title?: string;
  seo_title?: string;
  closeup_unified_title?: string;
  origin_pinner?: { full_name?: string; username?: string };
  native_creator?: { full_name?: string; username?: string };
  closeup_attribution?: { full_name?: string; username?: string };
  images?: Record<string, { url?: string }>;
  videos?: { video_list?: Record<string, { url?: string; width?: number }> };
  story_pin_data?: {
    pages?: Array<{
      blocks?: Array<{
        image?: { images?: Record<string, { url?: string }> };
        video?: { video_list?: Record<string, { url?: string; width?: number }> };
      }>;
    }>;
  };
  carousel_data?: {
    carousel_slots?: Array<{
      images?: Record<string, { url?: string }>;
    }>;
  };
};

function pickBestImageUrl(images?: Record<string, { url?: string }>): string | null {
  if (!images) return null;
  for (const key of ["orig", "736x", "564x", "474x", "236x"]) {
    const candidate = images[key]?.url;
    if (isSafePinimgUrl(candidate)) return candidate;
  }
  return null;
}

function pickBestVideoUrl(
  videoList?: Record<string, { url?: string; width?: number }>,
): string | null {
  if (!videoList) return null;
  const mp4Candidates = Object.values(videoList)
    .filter((entry) => isSafePinimgUrl(entry?.url) && /\.mp4(?:$|\?)/i.test(entry.url))
    .sort((a, b) => Number(b.width || 0) - Number(a.width || 0));
  return mp4Candidates[0]?.url ?? null;
}

export async function extractPinterestPinMedia(
  rawUrl: string,
  request: typeof fetch = fetch,
): Promise<PinterestPinMedia | null> {
  const resolvedUrl = await resolveShortPinterestUrl(rawUrl, request);
  const normalized = normalizePinterestUrl(resolvedUrl);
  if (!normalized) return null;

  const { pinId, canonicalUrl } = normalized;
  let title = "";
  let author = "";
  let thumbnail: string | null = null;
  const images = new Set<string>();
  const videos = new Set<string>();

  try {
    const pageRes = await request(canonicalUrl, {
      signal: AbortSignal.timeout(8000),
      headers: BROWSER_HEADERS,
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const pwsMatch = html.match(
        /<script[^>]*id="__PWS_INITIAL_PROPS__"[^>]*>([\s\S]*?)<\/script>/i,
      );
      if (pwsMatch?.[1]) {
        try {
          const parsed = JSON.parse(pwsMatch[1]) as {
            initialReduxState?: { pins?: Record<string, PwsPin> };
          };
          const pins = parsed.initialReduxState?.pins;
          const pin = (pins?.[pinId] ?? (pins ? Object.values(pins)[0] : undefined)) as
            PwsPin | undefined;
          if (pin) {
            const rawTitle =
              pin.grid_title || pin.title || pin.closeup_unified_title || pin.seo_title || "";
            if (typeof rawTitle === "string" && rawTitle.trim()) {
              title = rawTitle.trim().slice(0, 300);
            }
            const rawAuthor =
              pin.origin_pinner?.full_name ||
              pin.native_creator?.full_name ||
              pin.closeup_attribution?.full_name ||
              pin.origin_pinner?.username ||
              "";
            if (typeof rawAuthor === "string" && rawAuthor.trim()) {
              author = rawAuthor.trim().slice(0, 120);
            }

            if (Array.isArray(pin.carousel_data?.carousel_slots)) {
              for (const slot of pin.carousel_data.carousel_slots) {
                const slotImg = pickBestImageUrl(slot?.images);
                if (slotImg) images.add(slotImg);
              }
            }

            const mainImg = pickBestImageUrl(pin.images);
            if (mainImg) images.add(mainImg);

            const mainVideo = pickBestVideoUrl(pin.videos?.video_list);
            if (mainVideo) videos.add(mainVideo);

            if (Array.isArray(pin.story_pin_data?.pages)) {
              for (const page of pin.story_pin_data.pages) {
                for (const block of page?.blocks || []) {
                  const blockImg = pickBestImageUrl(block?.image?.images);
                  if (blockImg) images.add(blockImg);
                  const blockVid = pickBestVideoUrl(block?.video?.video_list);
                  if (blockVid) videos.add(blockVid);
                }
              }
            }
          }
        } catch {
          /* fall back to regex / oEmbed below */
        }
      }

      if (!images.size) {
        const ogImage =
          html.match(/property="og:image"\s+content="([^"]+)"/i)?.[1] ||
          html.match(/content="([^"]+)"\s+property="og:image"/i)?.[1];
        if (isSafePinimgUrl(ogImage)) images.add(ogImage);
      }
    }
  } catch {
    /* try oEmbed fallback below */
  }

  if (!thumbnail) thumbnail = [...images][0] ?? null;

  if (!thumbnail || !title || !author || !images.size) {
    try {
      const oembedRes = await request(
        `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(canonicalUrl)}`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (!title && typeof data.title === "string" && data.title.trim()) {
          title = data.title.trim().slice(0, 300);
        }
        if (!author && typeof data.author_name === "string" && data.author_name.trim()) {
          author = data.author_name.trim().slice(0, 120);
        }
        if (isSafePinimgUrl(data.thumbnail_url)) {
          thumbnail = data.thumbnail_url;
          if (!images.size) {
            const resizedMatch = data.thumbnail_url.match(
              /^(https:\/\/i\.pinimg\.com\/)(?:236x|474x|564x)(\/.+)$/,
            );
            let upgraded = data.thumbnail_url;
            if (resizedMatch) {
              for (const size of ["originals", "736x"]) {
                const candidate = `${resizedMatch[1]}${size}${resizedMatch[2]}`;
                try {
                  const head = await request(candidate, {
                    method: "HEAD",
                    signal: AbortSignal.timeout(4000),
                  });
                  if (head.ok) {
                    upgraded = candidate;
                    break;
                  }
                } catch {
                  /* try next size */
                }
              }
            }
            images.add(upgraded);
          }
        }
      }
    } catch {
      /* ignore oEmbed failure */
    }
  }

  const imageList = [...images];
  const videoList = [...videos];
  if (!thumbnail) thumbnail = imageList[0] ?? null;

  return {
    pinId,
    title: title || "Pin do Pinterest",
    author,
    thumbnail,
    images: imageList,
    videos: videoList,
  };
}

export function buildPinterestResolvedItems(
  pin: PinterestPinMedia,
  format: "video" | "audio" | "photo",
): ResolvedMediaItem[] {
  if (format === "video" && pin.videos.length > 0) {
    return pin.videos.map((url, idx) => ({
      url,
      filename: `pinterest_${pin.pinId}${idx > 0 ? `_${idx + 1}` : ""}.mp4`,
      kind: "video",
      ...(pin.thumbnail ? { thumb: pin.thumbnail } : {}),
    }));
  }

  return pin.images.map((url, idx) => {
    const extMatch = url.match(/\.(jpe?g|png|webp|gif)(?:$|\?)/i)?.[1]?.toLowerCase();
    const ext = extMatch === "jpeg" ? "jpg" : extMatch || "jpg";
    return {
      url,
      filename: `pinterest_${pin.pinId}${idx > 0 ? `_${idx + 1}` : ""}.${ext}`,
      kind: "photo",
    };
  });
}
