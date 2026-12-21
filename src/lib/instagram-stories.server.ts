import { socialPlatform, type ResolvedMediaItem } from "./direct-media";

export type InstagramStoryResult = {
  items: ResolvedMediaItem[];
  error: string | null;
};

function getStoryServiceConfig() {
  const rawUrl = process.env.INSTAGRAM_STORY_API_URL?.trim();
  const key = process.env.INSTAGRAM_STORY_API_KEY?.trim();
  if (!rawUrl || !key) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return { url: url.href.replace(/\/+$/, ""), key };
  } catch {
    return null;
  }
}

export async function resolveInstagramShareLink(
  rawUrl: string,
  request: typeof fetch = fetch,
): Promise<string | null> {
  const config = getStoryServiceConfig();
  if (!config) return null;
  const endpoint = new URL(config.url + "/v1/resolve-share");
  endpoint.searchParams.set("url", rawUrl);
  try {
    const response = await request(endpoint.href, {
      headers: { "X-API-Key": config.key, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    if (!response.ok) return null;
    const payload = await response.json() as { ok?: boolean; url?: string };
    if (payload.ok !== true || typeof payload.url !== "string") return null;
    const resolved = new URL(payload.url);
    if (
      resolved.protocol !== "https:" ||
      !["instagram.com", "www.instagram.com"].includes(resolved.hostname.toLowerCase()) ||
      !/^\\/(?:stories\\/[A-Za-z0-9._]+(?:\\/\\d+)?|p\\/[A-Za-z0-9_-]+|reel\\/[A-Za-z0-9_-]+|tv\\/[A-Za-z0-9_-]+)\\/?$/i.test(resolved.pathname) ||
      socialPlatform(resolved.href) !== "Instagram"
    ) return null;
    return resolved.href;
  } catch {
    return null;
  }
}

export async function resolveInstagramStories(
  rawUrl: string,
  request: typeof fetch = fetch,
): Promise<InstagramStoryResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { items: [], error: "Link de Story inválido." };
  }

  const match = parsed.pathname.match(/^\/stories\/([^/]+)(?:\/(\d+))?\/?$/i);
  if (!match || match[1]?.toLowerCase() === "highlights") {
    return { items: [], error: "Este formato de Story/Highlight ainda não é suportado. Use um Story ativo de um perfil." };
  }

  const config = getStoryServiceConfig();
  if (!config) {
    return {
      items: [],
      error: "O extrator de Stories ainda não foi conectado ao TrackFoundry. Configure INSTAGRAM_STORY_API_URL e INSTAGRAM_STORY_API_KEY no ambiente.",
    };
  }

  const username = match[1];
  const storyId = match[2];
  const endpoint = new URL(config.url + "/v1/stories/" + encodeURIComponent(username));
  if (storyId) endpoint.searchParams.set("story_id", storyId);

  try {
    const response = await request(endpoint.href, {
      method: "GET",
      headers: { "X-API-Key": config.key, Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    const payload = await response.json() as {
      ok?: boolean;
      detail?: string;
      items?: Array<{ id?: string; type?: string; url?: string; filename?: string }>;
    };
    if (!response.ok || payload.ok !== true || !Array.isArray(payload.items)) {
      const detail = typeof payload.detail === "string" ? payload.detail : "";
      return {
        items: [],
        error: detail || (response.status === 401
          ? "A chave do extrator de Stories está incorreta."
          : "Não foi possível consultar os Stories desse perfil."),
      };
    }

    const items = payload.items.flatMap((item) => {
      if (typeof item.url !== "string" || !/^https:\/\//i.test(item.url)) return [];
      let media: URL;
      try { media = new URL(item.url); } catch { return []; }
      const host = media.hostname.toLowerCase();
      if (
        media.protocol !== "https:" ||
        media.username ||
        media.password ||
        !(host.endsWith(".cdninstagram.com") || host.endsWith(".fbcdn.net"))
      ) return [];
      const kind = item.type === "video" ? "video" : item.type === "photo" ? "photo" : null;
      if (!kind) return [];
      const extension = kind === "video" ? "mp4" : "jpg";
      const safeId = (item.id || "story").replace(/[^0-9]/g, "").slice(0, 32) || "story";
      return [{
        url: media.href,
        filename: "instagram_story_" + username + "_" + safeId + "." + extension,
        kind,
      }];
    });

    return items.length
      ? { items, error: null }
      : { items: [], error: "O Instagram não retornou mídias válidas para esse Story." };
  } catch (error) {
    const cause = error instanceof Error ? error : new Error(String(error));
    return {
      items: [],
      error: /timed? ?out|timeout|aborted/i.test(cause.message)
        ? "O extrator de Stories demorou demais para responder. Tente novamente."
        : "Não foi possível conectar ao extrator de Stories. Verifique se o serviço está ativo.",
    };
  }
}
