import { socialPlatform } from "./direct-media";

export type MediaPreview = { platform: string; title: string; author: string; thumbnail: string | null } | null;

export async function fetchMediaPreview(url: string, request: typeof fetch = fetch): Promise<MediaPreview> {
  const platform = socialPlatform(url);
  if (!platform) return null;
  const endpoint = platform === "YouTube" ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
    : platform === "TikTok" ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}` : null;
  if (!endpoint) return { platform, title: "Post do Instagram", author: "", thumbnail: null };
  try {
    const response = await request(endpoint, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return { platform, title: `Vídeo do ${platform}`, author: "", thumbnail: null };
    const data = (await response.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    const thumb = typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://") ? data.thumbnail_url : null;
    return { platform, title: String(data.title || `Vídeo do ${platform}`).slice(0, 300), author: String(data.author_name || "").slice(0, 120), thumbnail: thumb };
  } catch {
    return { platform, title: `Vídeo do ${platform}`, author: "", thumbnail: null };
  }
}
