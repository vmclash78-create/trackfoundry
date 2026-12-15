import { z } from "zod";

export const SOCIAL_PLATFORMS = [
  "YouTube",
  "TikTok",
  "Instagram",
  "Twitter/X",
  "Pinterest",
  "Reddit",
  "SoundCloud",
  "Facebook",
  "Twitch",
  "Vimeo",
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];
export type DirectFormat = "video" | "audio" | "photo";
export type MediaKind = DirectFormat;

export type PlatformCapability = {
  formats: readonly DirectFormat[];
  defaultFormat: DirectFormat;
  label: string;
};

export const PLATFORM_CAPABILITIES: Record<SocialPlatform, PlatformCapability> = {
  YouTube: { formats: ["video", "audio"], defaultFormat: "video", label: "Vídeo e Áudio" },
  TikTok: {
    formats: ["video", "audio", "photo"],
    defaultFormat: "video",
    label: "Vídeo, Áudio e Fotos",
  },
  Instagram: {
    formats: ["video", "audio", "photo"],
    defaultFormat: "video",
    label: "Vídeo, Áudio e Fotos",
  },
  "Twitter/X": {
    formats: ["video", "audio", "photo"],
    defaultFormat: "video",
    label: "Vídeo, Áudio e Fotos",
  },
  Pinterest: { formats: ["photo", "video"], defaultFormat: "photo", label: "Fotos e Vídeos" },
  Reddit: {
    formats: ["video", "audio", "photo"],
    defaultFormat: "video",
    label: "Vídeo, Áudio e Fotos",
  },
  SoundCloud: { formats: ["audio"], defaultFormat: "audio", label: "Somente Áudio" },
  Facebook: {
    formats: ["video", "audio", "photo"],
    defaultFormat: "video",
    label: "Vídeo, Áudio e Fotos",
  },
  Twitch: { formats: ["video", "audio"], defaultFormat: "video", label: "Vídeo e Áudio" },
  Vimeo: { formats: ["video", "audio"], defaultFormat: "video", label: "Vídeo e Áudio" },
};

type PlatformMatcher = {
  platform: SocialPlatform;
  match: (host: string, url: URL) => boolean;
};

const PLATFORM_MATCHERS: readonly PlatformMatcher[] = [
  {
    platform: "YouTube",
    match: (host, url) => {
      if (host === "youtu.be") return /^\/[\w-]{11}\/?$/.test(url.pathname);
      if (
        !["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)
      ) {
        return false;
      }
      return (
        (url.pathname === "/watch" && /^[\w-]{11}$/.test(url.searchParams.get("v") || "")) ||
        /^\/(shorts|embed|live)\/[\w-]{11}\/?$/.test(url.pathname)
      );
    },
  },
  {
    platform: "TikTok",
    match: (host, url) => {
      if (
        ![
          "tiktok.com",
          "www.tiktok.com",
          "m.tiktok.com",
          "vm.tiktok.com",
          "vt.tiktok.com",
        ].includes(host)
      ) {
        return false;
      }
      return (
        /^\/@[^/]+\/video\/\d+\/?$/.test(url.pathname) ||
        /^\/@[^/]+\/photo\/\d+\/?$/.test(url.pathname) ||
        (/^(vm|vt)\./.test(host) && /^\/[\w-]+\/?$/.test(url.pathname)) ||
        /^\/t\/[\w-]+\/?$/.test(url.pathname)
      );
    },
  },
  {
    platform: "Instagram",
    match: (host, url) =>
      ["instagram.com", "www.instagram.com"].includes(host) &&
      (/^\/(reel|reels|p)\/[\w-]+\/?$/.test(url.pathname) ||
        /^\/share\/[\w-]+\/?$/.test(url.pathname)),
  },
  {
    platform: "Twitter/X",
    match: (host, url) =>
      [
        "twitter.com",
        "www.twitter.com",
        "mobile.twitter.com",
        "x.com",
        "www.x.com",
        "mobile.x.com",
      ].includes(host) &&
      /^\/(?:[^/]+\/status|i\/(?:web\/)?status)\/\d+(?:\/(?:video|photo)\/\d+)?\/?$/.test(
        url.pathname,
      ),
  },
  {
    platform: "Pinterest",
    match: (host, url) => {
      if (host === "pin.it") return /^\/[\w-]+\/?$/.test(url.pathname);
      return (
        /^(?:www\.|[a-z]{2}\.)?pinterest\.(?:com|com\.br)$/.test(host) &&
        /^\/pin\/[\w-]+(?:\/[^/]+)*\/?$/.test(url.pathname)
      );
    },
  },
  {
    platform: "Reddit",
    match: (host, url) => {
      if (host === "v.redd.it") return /^\/[\w-]+\/?$/.test(url.pathname);
      if (host === "i.redd.it") return /^\/[\w-]+\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname);
      if (
        ![
          "reddit.com",
          "www.reddit.com",
          "old.reddit.com",
          "new.reddit.com",
          "m.reddit.com",
        ].includes(host)
      ) {
        return false;
      }
      return /^\/(?:(?:r|u|user)\/[^/]+\/(?:comments|s)\/[\w-]+(?:\/.*)?|comments\/[\w-]+(?:\/.*)?|gallery\/[\w-]+(?:\/.*)?|video\/[\w-]+\/?)$/.test(
        url.pathname,
      );
    },
  },
  {
    platform: "SoundCloud",
    match: (host, url) => {
      if (host === "on.soundcloud.com") return /^\/[\w-]+\/?$/.test(url.pathname);
      if (!["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(host)) {
        return false;
      }
      return /^\/(?!discover(?:\/|$)|stream(?:\/|$)|charts(?:\/|$)|upload(?:\/|$)|settings(?:\/|$)|signin(?:\/|$)|login(?:\/|$)|you(?:\/|$)|pages(?:\/|$)|search(?:\/|$))[^/]+\/[^/]+(?:\/.*)?$/.test(
        url.pathname,
      );
    },
  },
  {
    platform: "Facebook",
    match: (host, url) => {
      if (host === "fb.watch") return /^\/[\w-]+\/?$/.test(url.pathname);
      if (
        !["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com"].includes(host)
      ) {
        return false;
      }
      return (
        ((url.pathname === "/watch" || url.pathname === "/watch/") &&
          Boolean(url.searchParams.get("v"))) ||
        (url.pathname === "/video.php" && Boolean(url.searchParams.get("v"))) ||
        ((url.pathname === "/photo" || url.pathname === "/photo.php") &&
          Boolean(url.searchParams.get("fbid") || url.searchParams.get("v"))) ||
        /^\/(?:reel|reels|videos)\/[\w-]+\/?$/.test(url.pathname) ||
        /^\/[^/]+\/(?:videos|posts)\/[\w-]+\/?$/.test(url.pathname) ||
        /^\/share\/(?:[vrp]\/)?[\w-]+\/?$/.test(url.pathname)
      );
    },
  },
  {
    platform: "Twitch",
    match: (host, url) => {
      if (host === "clips.twitch.tv") return /^\/[\w-]+\/?$/.test(url.pathname);
      if (!["twitch.tv", "www.twitch.tv", "m.twitch.tv"].includes(host)) return false;
      return (
        /^\/videos\/\d+\/?$/.test(url.pathname) || /^\/[^/]+\/clip\/[\w-]+\/?$/.test(url.pathname)
      );
    },
  },
  {
    platform: "Vimeo",
    match: (host, url) => {
      if (host === "player.vimeo.com") return /^\/video\/\d+\/?$/.test(url.pathname);
      if (!["vimeo.com", "www.vimeo.com"].includes(host)) return false;
      return /^\/(?:\d+(?:\/[\da-f]+)?|channels\/[^/]+\/\d+)\/?$/i.test(url.pathname);
    },
  },
];

export function socialPlatform(value: string): SocialPlatform | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    for (const entry of PLATFORM_MATCHERS) {
      if (entry.match(host, url)) return entry.platform;
    }
    return null;
  } catch {
    return null;
  }
}

export function inferFormatForUrl(rawUrl: string, platform: SocialPlatform): DirectFormat {
  const capability = PLATFORM_CAPABILITIES[platform];
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (
      (platform === "TikTok" && /\/photo\/\d+/.test(path)) ||
      (platform === "Twitter/X" && /\/photo\/\d+/.test(path)) ||
      (platform === "Instagram" && /^\/p\//.test(path)) ||
      (platform === "Reddit" && (host === "i.redd.it" || /^\/gallery\//.test(path))) ||
      (platform === "Facebook" && /^\/(?:photo(?:\.php)?|share\/p\/)/.test(path))
    ) {
      return "photo";
    }
  } catch {
    /* Fall back to platform default format */
  }
  return capability.defaultFormat;
}

export const directMediaSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (value) => socialPlatform(value) !== null,
      "Cole um link válido (YouTube, TikTok, Instagram, Twitter/X, Pinterest, Reddit, SoundCloud, Facebook, Twitch ou Vimeo).",
    ),
  format: z.enum(["audio", "video", "photo"]),
});
export type DirectMediaInput = z.infer<typeof directMediaSchema>;
export type ResolvedMediaItem = {
  url: string;
  filename: string;
  kind: MediaKind;
  thumb?: string;
};
export type DirectMediaResult = {
  file: { url: string; filename: string } | null;
  files?: ResolvedMediaItem[];
  error: string | null;
};

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif)$/i;
const AUDIO_EXT_REGEX = /\.(mp3|m4a|ogg|opus|wav)$/i;

export function parseResolvedFile(
  value: unknown,
  resolverOrigin: string,
  format: DirectMediaInput["format"],
) {
  const parsed = z
    .object({
      status: z.literal("tunnel"),
      url: z.string().url(),
      filename: z.string().min(1).max(300),
    })
    .safeParse(value);
  if (!parsed.success) throw new Error("Unsupported provider response");
  const url = new URL(parsed.data.url);
  if (
    url.protocol !== "https:" ||
    url.origin !== resolverOrigin ||
    url.username ||
    url.password ||
    url.pathname !== "/tunnel"
  )
    throw new Error("Unsafe media URL");
  const filename = parsed.data.filename.replace(/[\\/\u0000-\u001f]/g, "_");
  const validFormat =
    format === "audio"
      ? /\.mp3$/i.test(filename)
      : format === "photo"
        ? IMAGE_EXT_REGEX.test(filename)
        : /\.mp4$/i.test(filename) || IMAGE_EXT_REGEX.test(filename);
  if (!validFormat) throw new Error("Unexpected file format");
  return { url: url.href, filename };
}

export const DIRECT_RESOLVER_DEFAULT_URL = "https://trackfoundry-cobalt.onrender.com/";

export interface ClientDirectDownloadParams {
  url: string;
  mode: DirectFormat;
  videoQuality?: string | undefined;
}

export type ClientDirectMediaResult = {
  url: string;
  filename: string;
  kind: MediaKind;
  items: ResolvedMediaItem[];
};

type CobaltErrorPayload = {
  text?: string;
  error?: { code?: string };
};

type CobaltPickerEntry = {
  type?: string;
  url?: string;
  thumb?: string;
};

type CobaltDirectPayload = {
  status?: string;
  url?: string;
  filename?: string;
  text?: string;
  error?: { code?: string };
  picker?: CobaltPickerEntry[];
};

const TRACKING_QUERY_PARAMS = new Set([
  "igsh",
  "fbclid",
  "is_from_webapp",
  "sender_device",
  "_r",
  "_t",
  "u_code",
  "web_id",
  "share_app_id",
  "share_item_id",
  "tt_from",
]);

export function sanitizeDirectMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (TRACKING_QUERY_PARAMS.has(lower) || lower.startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function inferMediaKind(
  url: string,
  filename?: string,
  pickerType?: string,
  fallbackMode: MediaKind = "video",
): MediaKind {
  if (pickerType === "photo") return "photo";
  if (pickerType === "audio") return "audio";
  if (pickerType === "video" || pickerType === "gif") return "video";
  if (filename) {
    if (IMAGE_EXT_REGEX.test(filename)) return "photo";
    if (AUDIO_EXT_REGEX.test(filename)) return "audio";
    if (/\.(mp4|mov|webm)$/i.test(filename)) return "video";
  }
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (IMAGE_EXT_REGEX.test(pathname)) return "photo";
    if (AUDIO_EXT_REGEX.test(pathname)) return "audio";
    if (/\.mp4$/i.test(pathname)) return "video";
  } catch {
    /* ignore */
  }
  return fallbackMode;
}

function inferImageExtension(rawUrl: string): string {
  try {
    const match = new URL(rawUrl).pathname.match(/\.(jpe?g|png|webp|gif)$/i);
    if (match?.[1]) return match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  } catch {
    /* ignore */
  }
  return "jpg";
}

export export function sanitizeDirectFilename(
  name: string | undefined,
  kind: MediaKind,
  rawUrl = "",
  index?: number,
): string {
  const ext = kind === "audio" ? "mp3" : kind === "photo" ? inferImageExtension(rawUrl) : "mp4";
  const suffix = index !== undefined && index > 0 ? `_${index + 1}` : "";
  const fallback = `media_${Date.now()}${suffix}.${ext}`;
  if (!name || !name.trim()) return fallback;
  const safeName = [...name.trim()]
    .map((ch) => (ch === "\\" || ch === "/" || ch.charCodeAt(0) < 32 ? "_" : ch))
    .join("");
  return safeName.replace(/\.[a-z0-9]{1,8}$/i, `.${ext}`);
}

export function normalizeCobaltPickerItems(
  picker: Array<{ type?: string; url?: string; thumb?: string }>,
  requestedFormat: MediaKind,
): ResolvedMediaItem[] {
  const validUrl = (raw: string | undefined): string | null => {
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : null;
    } catch { return null; }
  };
  const normalized = picker.flatMap((entry, index) => {
    const url = validUrl(entry.url);
    if (!url) return [];
    const kind = inferMediaKind(url, undefined, entry.type, requestedFormat);
    const thumb = validUrl(entry.thumb) || undefined;
    return [{ url, filename: sanitizeDirectFilename(undefined, kind, url, index), kind, ...(thumb ? { thumb } : {}) }];
  });
  if (requestedFormat === "photo") {
    const photos = normalized.filter((item) => item.kind === "photo");
    if (photos.length) return photos;
    return normalized.flatMap((item, index) => item.kind === "video" && item.thumb ? [{
      url: item.thumb,
      filename: sanitizeDirectFilename(undefined, "photo", item.thumb, index),
      kind: "photo" as const,
    }] : []);
  }
  return normalized.filter((item) => item.kind === requestedFormat);
}
function assertSafeMediaUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("URL de mídia inválida retornada pelo resolvedor.");
  }
  return parsed.href;
}

export function isTunnelMediaUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).pathname === "/tunnel";
  } catch {
    return false;
  }
}

export function isProxyableMediaCdn(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return /^(?:[a-z0-9-]+\.)?pinimg\.com$/i.test(host) || host === "i.redd.it";
  } catch {
    return false;
  }
}

export async function requestClientDirectMediaBundle(
  params: ClientDirectDownloadParams,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ClientDirectMediaResult> {
  const cleanUrl = sanitizeDirectMediaUrl(params.url);

  const response = await fetcher(DIRECT_RESOLVER_DEFAULT_URL, {
    method: "POST",
    ...(signal ? { signal } : {}),
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: cleanUrl,
      videoQuality: params.mode === "video" ? params.videoQuality || "720" : undefined,
      downloadMode: params.mode === "audio" ? "audio" : "auto",
      audioFormat: params.mode === "audio" ? "mp3" : undefined,
    }),
  });

  if (!response.ok) {
    const errorData = (await response.json().catch(() => null)) as CobaltErrorPayload | null;
    throw new Error(errorData?.text || errorData?.error?.code || `HTTP ${response.status}`);
  }

  const data = (await response.json()) as CobaltDirectPayload;

  if (
    (data.status === "tunnel" || data.status === "redirect" || data.status === "stream") &&
    typeof data.url === "string" &&
    data.url
  ) {
    const safeUrl = assertSafeMediaUrl(data.url);
    // The explicitly selected download mode must override a misleading provider filename.
    const kind: MediaKind = params.mode;
    const filename = sanitizeDirectFilename(data.filename, kind, safeUrl);
    return {
      url: safeUrl,
      filename,
      kind,
      items: [{ url: safeUrl, filename, kind }],
    };
  }

  if (data.status === "picker" && Array.isArray(data.picker)) {
    const validEntries = data.picker.filter(
      (entry): entry is CobaltPickerEntry & { url: string } =>
        typeof entry?.url === "string" && entry.url.length > 0,
    );
    const chosen = normalizeCobaltPickerItems(validEntries, params.mode);
    if (chosen[0]) {
      return {
        url: chosen[0].url,
        filename: chosen[0].filename,
        kind: chosen[0].kind,
        items: chosen,
      };
    }
    if (params.mode === "photo") {
      throw new Error("Este link não disponibilizou uma foto nem uma capa de vídeo para baixar.");
    }
  }

  throw new Error(
    data.text || data.error?.code || "Formato de resposta não suportado pelo resolvedor.",
  );
}

export async function requestClientDirectMedia(
  params: ClientDirectDownloadParams,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ url: string; filename: string }> {
  const result = await requestClientDirectMediaBundle(params, fetcher, signal);
  return { url: result.url, filename: result.filename };
}
