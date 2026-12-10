import { z } from "zod";

export function socialPlatform(value: string): "YouTube" | "TikTok" | "Instagram" | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
      return host === "youtu.be" ? (/^\\/[\\w-]{11}$/.test(url.pathname) ? "YouTube" : null)
        : ((url.pathname === "/watch" && /^[\\w-]{11}$/.test(url.searchParams.get("v") || "")) || /^\\/(shorts|embed)\\/[\\w-]{11}\\/?$/.test(url.pathname) ? "YouTube" : null);
    }
    if (["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(host)) {
      return /^\\/@[^/]+\\/video\\/\\d+\\/?$/.test(url.pathname) || (/^(vm|vt)\\./.test(host) && /^\\/[\\w-]+\\/?$/.test(url.pathname)) || /^\\/t\\/[\\w-]+\\/?$/.test(url.pathname) ? "TikTok" : null;
    }
    if (["instagram.com", "www.instagram.com"].includes(host) && /^\\/(reel|reels|p)\\/[\\w-]+\\/?$/.test(url.pathname)) return "Instagram";
    return null;
  } catch { return null; }
}

export const directMediaSchema = z.object({
  url: z.string().trim().max(2000).refine((value) => socialPlatform(value) !== null, "Cole um link de vídeo do YouTube, TikTok ou Instagram."),
  format: z.enum(["audio", "video"]),
});
export type DirectMediaInput = z.infer<typeof directMediaSchema>;
export type DirectMediaResult = { file: { url: string; filename: string } | null; error: string | null };

export const DIRECT_RESOLVER_DEFAULT_URL = "https://trackfoundry-cobalt.onrender.com/";

export interface ClientDirectDownloadParams {
  url: string;
  mode: "audio" | "video";
  videoQuality?: string;
}

export async function requestClientDirectMedia(
  params: ClientDirectDownloadParams,
  request: typeof fetch = fetch,
) {
  const cleanUrl = directMediaSchema.parse({ url: params.url.trim(), format: params.mode }).url;
  const endpoint = new URL(DIRECT_RESOLVER_DEFAULT_URL);
  const response = await request(endpoint.href, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: cleanUrl,
      videoQuality: params.mode === "video" ? (params.videoQuality || "720") : undefined,
      downloadMode: params.mode === "audio" ? "audio" : "auto",
      audioFormat: params.mode === "audio" ? "mp3" : undefined,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({})) as { text?: string };
    throw new Error(errorData.text || `HTTP ${response.status}`);
  }

  const data: unknown = await response.json();
  // Only same-resolver tunnel URLs are accepted. Redirects and picker URLs can
  // point at arbitrary hosts and are deliberately left to the server fallback.
  return parseResolvedFile(data, endpoint.origin, params.mode);
}

export function parseResolvedFile(value: unknown, resolverOrigin: string, format: DirectMediaInput["format"]) {
  const parsed = z.object({ status: z.literal("tunnel"), url: z.string().url(), filename: z.string().min(1).max(300) }).safeParse(value);
  if (!parsed.success) throw new Error("Unsupported provider response");
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" || url.origin !== resolverOrigin || url.username || url.password || url.pathname !== "/tunnel") throw new Error("Unsafe media URL");
  const filename = parsed.data.filename.replace(/[\\/\\u0000-\\u001f]/g, "_");
  if (!(format === "audio" ? /\\.mp3$/i : /\\.mp4$/i).test(filename)) throw new Error("Unexpected file format");
  return { url: url.href, filename };
}
