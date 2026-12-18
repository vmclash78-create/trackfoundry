import {
  directMediaSchema,
  inferMediaKind,
  normalizeCobaltPickerItems,
  sanitizeDirectFilename,
  parseResolvedFile,
  socialPlatform,
  type DirectMediaInput,
  type DirectMediaResult,
  type ResolvedMediaItem,
} from "./direct-media";
import { buildPinterestResolvedItems, extractPinterestPinMedia } from "./pinterest.server";

const INSTAGRAM_SHARE_HOSTS = new Set(["instagram.com", "www.instagram.com"]);

async function expandInstagramShareUrl(rawUrl: string, request: typeof fetch): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (
    parsed.protocol !== "https:" ||
    !INSTAGRAM_SHARE_HOSTS.has(parsed.hostname.toLowerCase()) ||
    !/^\/share\/[\w-]+\/?$/.test(parsed.pathname)
  ) return rawUrl;

  try {
    const response = await request(parsed.href, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; TrackFoundry/1.0)",
      },
    });
    const candidates = [response.url];
    if (!response.url || new URL(response.url).pathname === parsed.pathname) {
      const html = await response.text();
      const canonical =
        /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i.exec(html)?.[1] ||
        /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
      if (canonical) candidates.push(canonical.replace(/&amp;/g, "&"));
    }
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        const resolved = new URL(candidate, parsed.origin);
        if (
          resolved.protocol === "https:" &&
          INSTAGRAM_SHARE_HOSTS.has(resolved.hostname.toLowerCase()) &&
          socialPlatform(resolved.href) === "Instagram"
        ) return resolved.href;
      } catch {
        // Ignore malformed redirect or metadata candidates.
      }
    }
  } catch {
    // Keep original URL; the resolver will return a useful error.
  }
  return rawUrl;
}

async function resolveDirectFallback(
  input: DirectMediaInput,
  request: typeof fetch,
): Promise<DirectMediaResult | null> {
  const platform = socialPlatform(input.url);
  if (platform === "Pinterest") {
    const pin = await extractPinterestPinMedia(input.url, request);
    if (!pin) return null;
    const items = buildPinterestResolvedItems(pin, input.format);
    if (!items[0]) return null;
    return {
      file: { url: items[0].url, filename: items[0].filename },
      files: items,
      error: null,
    };
  }

  if (platform === "Reddit") {
    try {
      const parsed = new URL(input.url);
      if (parsed.hostname.toLowerCase() === "i.redd.it") {
        const seg = parsed.pathname.split("/").filter(Boolean).at(-1) || "reddit_image.jpg";
        return {
          file: { url: parsed.href, filename: seg },
          files: [{ url: parsed.href, filename: seg, kind: "photo" }],
          error: null,
        };
      }
    } catch {
      /* ignore */
    }
  }

  return null;
}

export async function resolveDirectMedia(
  input: DirectMediaInput,
  config: { endpoint?: string; key?: string },
  request: typeof fetch = fetch,
): Promise<DirectMediaResult> {
  const parsedInput = directMediaSchema.parse(input);
  const expandedUrl = await expandInstagramShareUrl(parsedInput.url, request);
  const data: DirectMediaInput = { ...parsedInput, url: expandedUrl };
  if (!config.endpoint) {
    const directFallback = await resolveDirectFallback(data, request);
    if (directFallback) return directFallback;
    return {
      file: null,
      error:
        "O download direto ainda precisa de um serviço de extração autorizado. O Pen Drive continua disponível na outra área.",
    };
  }
  try {
    const endpoint = new URL(config.endpoint);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    )
      throw new Error("Invalid resolver configuration");
    const response = await request(endpoint, {
      method: "POST",
      // Follow redirects from the resolver host to its actual API endpoint.
      redirect: "follow",
      signal: AbortSignal.timeout(70000),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(config.key ? { Authorization: `Api-Key ${config.key}` } : {}),
      },
      // Keep the server-side Shortcut request identical to the request that
      // already works in the browser-based Direct Download flow.
      body: JSON.stringify({
        url: data.url,
        videoQuality: data.format === "video" ? "720" : undefined,
        downloadMode: data.format === "audio" ? "audio" : "auto",
        audioFormat: data.format === "audio" ? "mp3" : undefined,
        alwaysProxy: true,
      }),
    });
    if (!response.ok) {
      const directFallback = await resolveDirectFallback(data, request);
      if (directFallback) return directFallback;
      const providerBody = await response.text();
      let code = "";
      let providerMessage = "";
      try {
        const providerJson = JSON.parse(providerBody);
        code = String(providerJson?.error?.code ?? "");
        providerMessage = String(providerJson?.error?.message ?? "");
      } catch {
        // Do not expose or log arbitrary provider response bodies.
      }
      // Log only provider status and a constrained error code; never the input URL,
      // resolver URL, credentials, or raw response body.
      console.error("[TrackFoundry] media provider rejected request", {
        status: response.status,
        code: code.slice(0, 120),
        message: providerMessage.slice(0, 180),
        platform: socialPlatform(data.url),
      });
      if (code.includes("youtube"))
        return {
          file: null,
          error:
            "O YouTube bloqueou este servidor de download. Use o Repertório e Pen Drive para músicas do YouTube.",
        };
      if (code.startsWith("error.api.fetch.critical"))
        return {
          file: null,
          error:
            "O servidor de extração falhou ao buscar esta plataforma no momento. Tente novamente em instantes.",
        };
      if (code.startsWith("error.api.fetch") || code.startsWith("error.api.content"))
        return {
          file: null,
          error:
            "O Instagram recusou a extração deste link. Isso pode ocorrer com links de compartilhamento, conteúdo que exige login ou bloqueio temporário. Tente copiar o link direto da publicação/Reel, em vez do link /share/.",
        };
    }
    if (!response.ok)
      return {
        file: null,
        error:
          response.status === 401 || response.status === 403
            ? "O serviço de download precisa de acesso autorizado. Confira a configuração antes de tentar novamente."
            : "O serviço de download está indisponível. Tente novamente mais tarde.",
      };
    const body = await response.text();
    if (body.length > 32000) throw new Error("Oversized provider response");
    const json = JSON.parse(body) as {
      status?: string;
      url?: string;
      filename?: string;
      picker?: Array<{ type?: string; url?: string }>;
    };
    if (
      (json.status === "redirect" || json.status === "stream") &&
      typeof json.url === "string" &&
      json.url
    ) {
      const parsedRedirect = new URL(json.url);
      if (
        parsedRedirect.protocol !== "https:" ||
        parsedRedirect.username ||
        parsedRedirect.password
      ) {
        throw new Error("Unsafe media URL");
      }
      // Respect the requested format even when the provider returns a misleading filename.
      const kind = data.format;
      const safeName = sanitizeDirectFilename(
        typeof json.filename === "string" ? json.filename : undefined,
        kind,
        parsedRedirect.href,
      );
      return {
        file: { url: parsedRedirect.href, filename: safeName },
        files: [{ url: parsedRedirect.href, filename: safeName, kind }],
        error: null,
      };
    }
    if (json.status === "picker" && Array.isArray(json.picker) && json.picker.length > 0) {
      const items = normalizeCobaltPickerItems(json.picker, data.format);
      if (items[0]) {
        return {
          file: { url: items[0].url, filename: items[0].filename },
          files: items,
          error: null,
        };
      }
      if (data.format === "photo") {
        return { file: null, error: "Este link não disponibilizou uma foto nem uma capa de vídeo para baixar." };
      }
    }
    const resolved = parseResolvedFile(json, endpoint.origin, data.format);
    return {
      file: resolved,
      files: [
        {
          ...resolved,
          kind: inferMediaKind(resolved.url, resolved.filename, undefined, data.format),
        },
      ],
      error: null,
    };
  } catch (error) {
    // Keep the original cause in server logs so production failures can be diagnosed.
    // Never log the submitted social URL, resolver URL, or API key.
    const cause = error instanceof Error ? error : new Error(String(error));
    console.error("[TrackFoundry] direct media resolver failed", {
      name: cause.name,
      message: cause.message.slice(0, 500),
    });

    const directFallback = await resolveDirectFallback(data, request);
    if (directFallback) return directFallback;

    const isTimeout =
      cause.name === "AbortError" ||
      cause.name === "TimeoutError" ||
      /timed? ?out|timeout|aborted/i.test(cause.message);
    return {
      file: null,
      error: isTimeout
        ? "O servidor de extração demorou demais para responder. Tente novamente."
        : "O servidor de extração falhou ao preparar a mídia. Consulte os logs do TrackFoundry para identificar a causa.",
    };
  }
}
