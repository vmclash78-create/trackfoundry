import { z } from "zod";

export function socialPlatform(value: string): "YouTube" | "TikTok" | "Instagram" | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
      return host === "youtu.be" ? (/^\/[\w-]{11}$/.test(url.pathname) ? "YouTube" : null)
        : ((url.pathname === "/watch" && /^[\w-]{11}$/.test(url.searchParams.get("v") || "")) || /^\/(shorts|embed)\/[\w-]{11}\/?$/.test(url.pathname) ? "YouTube" : null);
    }
    if (["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(host)) {
      return /^\/@[^/]+\/video\/\d+\/?$/.test(url.pathname) || (/^(vm|vt)\./.test(host) && /^\/[\w-]+\/?$/.test(url.pathname)) || /^\/t\/[\w-]+\/?$/.test(url.pathname) ? "TikTok" : null;
    }
    if (["instagram.com", "www.instagram.com"].includes(host) && /^\/(reel|reels|p)\/[\w-]+\/?$/.test(url.pathname)) return "Instagram";
    return null;
  } catch { return null; }
}

export const directMediaSchema = z.object({
  url: z.string().trim().max(2000).refine((value) => socialPlatform(value) !== null, "Cole um link de vídeo do YouTube, TikTok ou Instagram."),
  format: z.enum(["audio", "video"]),
});
export type DirectMediaInput = z.infer<typeof directMediaSchema>;
export type DirectMediaResult = { file: { url: string; filename: string } | null; error: string | null };

export function parseResolvedFile(value: unknown, resolverOrigin: string, format: DirectMediaInput["format"]) {
  const parsed = z.object({ status: z.literal("tunnel"), url: z.string().url(), filename: z.string().min(1).max(300) }).safeParse(value);
  if (!parsed.success) throw new Error("Unsupported provider response");
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" || url.origin !== resolverOrigin || url.username || url.password || url.pathname !== "/tunnel") throw new Error("Unsafe media URL");
  const filename = parsed.data.filename.replace(/[\\/\u0000-\u001f]/g, "_");
  if (!(format === "audio" ? /\.mp3$/i : /\.mp4$/i).test(filename)) throw new Error("Unexpected file format");
  return { url: url.href, filename };
}

export const DIRECT_RESOLVER_DEFAULT_URL = "https://trackfoundry-cobalt.onrender.com/";

export interface ClientDirectDownloadParams {
  url: string;
  mode: "audio" | "video";
  videoQuality?: string | undefined;
}

type CobaltErrorPayload = {
  text?: string;
  error?: { code?: string };
};

type CobaltDirectPayload = {
  status?: string;
  url?: string;
  filename?: string;
  text?: string;
  error?: { code?: string };
  picker?: Array<{ url?: string }>;
};

export function sanitizeDirectMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (lower === "igsh" || lower === "fbclid" || lower.startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function sanitizeDirectFilename(name: string | undefined, mode: ClientDirectDownloadParams["mode"]): string {
  const fallback = `media_${Date.now()}.${mode === "audio" ? "mp3" : "mp4"}`;
  if (!name || !name.trim()) return fallback;
  return [...name.trim()]
    .map((ch) => (ch === "\\" || ch === "/" || ch.charCodeAt(0) < 32 ? "_" : ch))
    .join("");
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

export async function requestClientDirectMedia(
  params: ClientDirectDownloadParams,
  fetcher: typeof fetch = fetch,
): Promise<{ url: string; filename: string }> {
  const cleanUrl = sanitizeDirectMediaUrl(params.url);

  const response = await fetcher(DIRECT_RESOLVER_DEFAULT_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: cleanUrl,
      downloadMode: params.mode === "audio" ? "audio" : "auto",
      audioFormat: "mp3",
      audioBitrate: "128",
      videoQuality: params.mode === "video" ? params.videoQuality || "720" : undefined,
      youtubeVideoCodec: "h264",
      youtubeVideoContainer: "mp4",
      allowH265: false,
      alwaysProxy: true,
      filenameStyle: "pretty",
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
    return {
      url: assertSafeMediaUrl(data.url),
      filename: sanitizeDirectFilename(data.filename, params.mode),
    };
  }

  const firstPicker = Array.isArray(data.picker) ? data.picker[0] : undefined;
  if (data.status === "picker" && typeof firstPicker?.url === "string" && firstPicker.url) {
    return {
      url: assertSafeMediaUrl(firstPicker.url),
      filename: sanitizeDirectFilename(undefined, params.mode),
    };
  }

  throw new Error(data.text || data.error?.code || "Formato de resposta não suportado pelo resolvedor.");
}
