import { socialPlatform, type ResolvedMediaItem } from "./direct-media";

export type InstagramStoryResult = {
  items: ResolvedMediaItem[];
  error: string | null;
};

function getStoryServiceConfig(workerEnv?: unknown) {
  const runtimeEnv =
    workerEnv ?? (globalThis as typeof globalThis & { __env__?: unknown }).__env__;
  if (!runtimeEnv || typeof runtimeEnv !== "object") return null;
  const bindings = runtimeEnv as Record<string, unknown>;
  const rawUrl = typeof bindings.INSTAGRAM_STORY_API_URL === "string"
    ? bindings.INSTAGRAM_STORY_API_URL.trim()
    : "";
  const key = typeof bindings.INSTAGRAM_STORY_API_KEY === "string"
    ? bindings.INSTAGRAM_STORY_API_KEY.trim()
    : "";
  if (!rawUrl || !key) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return { url: url.href.replace(/\/+$/, ""), key };
  } catch {
    return null;
  }
}

export type InstagramShareResolution = { url: string | null; reason: string | null };

/** Same as resolveInstagramShareLink, but also reports why resolution failed. */
export async function resolveInstagramShareLinkDetailed(
  rawUrl: string,
  request: typeof fetch = fetch,
  workerEnv?: unknown,
): Promise<InstagramShareResolution> {
  const config = getStoryServiceConfig(workerEnv);
  if (!config) {
    return {
      url: null,
      reason: "INSTAGRAM_STORY_API_URL/INSTAGRAM_STORY_API_KEY não estão visíveis para o Worker (ausentes ou URL inválida: use https:// sem barra extra).",
    };
  }
  const endpoint = new URL(config.url + "/v1/resolve-share");
  endpoint.searchParams.set("url", rawUrl);
  try {
    const response = await request(endpoint.href, {
      headers: { "X-API-Key": config.key, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    let payload: { ok?: boolean; url?: string; detail?: string } = {};
    try { payload = await response.json() as typeof payload; } catch { /* not JSON */ }
    if (!response.ok) {
      const detail = typeof payload.detail === "string" ? payload.detail : "";
      return {
        url: null,
        reason: "Serviço de Stories respondeu HTTP " + response.status + (detail ? ": " + detail : "."),
      };
    }
    if (payload.ok !== true || typeof payload.url !== "string") {
      return { url: null, reason: "Resposta inesperada do serviço de Stories." };
    }
    const resolved = new URL(payload.url);
    if (
      resolved.protocol !== "https:" ||
      !["instagram.com", "www.instagram.com"].includes(resolved.hostname.toLowerCase()) ||
      !/^\/(?:stories\/[A-Za-z0-9._]+(?:\/\d+)?|p\/[A-Za-z0-9_-]+|reel\/[A-Za-z0-9_-]+|tv\/[A-Za-z0-9_-]+)\/?$/i.test(resolved.pathname) ||
      socialPlatform(resolved.href) !== "Instagram"
    ) return { url: null, reason: "O serviço devolveu um destino que não é uma publicação ou Story válido." };
    return { url: resolved.href, reason: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      url: null,
      reason: /timed? ?out|timeout|aborted/i.test(message)
        ? "O serviço de Stories não respondeu a tempo."
        : "Não foi possível conectar ao serviço de Stories.",
    };
  }
}

export async function resolveInstagramShareLink(
  rawUrl: string,
  request: typeof fetch = fetch,
  workerEnv?: unknown,
): Promise<string | null> {
  return (await resolveInstagramShareLinkDetailed(rawUrl, request, workerEnv)).url;
}

export async function resolveInstagramStories(
  rawUrl: string,
  request: typeof fetch = fetch,
  workerEnv?: unknown,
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

  const config = getStoryServiceConfig(workerEnv);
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
