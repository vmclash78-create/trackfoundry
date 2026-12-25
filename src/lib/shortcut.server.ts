import {
  inferFormatForUrl,
  inferMediaKind,
  isProxyableMediaCdn,
  PLATFORM_CAPABILITIES,
  sanitizeDirectMediaUrl,
  SOCIAL_PLATFORMS,
  socialPlatform,
  type DirectFormat,
  type ResolvedMediaItem,
} from "./direct-media";
import { resolveDirectMedia } from "./direct-media.server";
import { getMediaResolverConfig } from "./media-resolver-config.server";
import { fetchInstagramCarouselItems, fetchMediaPreview } from "./media-preview.server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

const MAX_SHORTCUT_PROXY_BYTES = 15 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const requestWindows = new Map<string, { startedAt: number; count: number }>();

function isRateLimited(request: Request): boolean {
  const client = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "anonymous";
  const now = Date.now();
  const current = requestWindows.get(client);
  if (!current || now - current.startedAt >= RATE_LIMIT_WINDOW_MS) {
    requestWindows.set(client, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > RATE_LIMIT_MAX_REQUESTS;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

function safeAttachmentFilename(filename: string): string {
  const cleaned = filename.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "trackfoundry_media";
}

function extractSharedUrl(raw: string): string {
  const trimmed = raw.trim();
  const match = /https?:\/\/[^\s<>"')]+/i.exec(trimmed);
  return match ? match[0].replace(/[.,;!?]+$/, "") : trimmed;
}

function resolveDownloadUrl(
  origin: string,
  mediaUrl: string,
  format: DirectFormat,
  index = 0,
): string {
  const indexSuffix = index > 0 ? `&index=${index}` : "";
  return `${origin}/api/shortcut?url=${encodeURIComponent(mediaUrl)}&format=${encodeURIComponent(format)}&download=1${indexSuffix}`;
}

function isResolverTunnelUrl(mediaUrl: string, resolverEndpoint: string | undefined): boolean {
  if (!resolverEndpoint) return false;
  try {
    const media = new URL(mediaUrl);
    const resolver = new URL(resolverEndpoint);
    return (
      media.protocol === "https:" &&
      media.origin === resolver.origin &&
      media.pathname === "/tunnel" &&
      !media.username &&
      !media.password
    );
  } catch {
    return false;
  }
}

function attachmentResponse(source: Response, filename: string): Response {
  return new Response(source.body, {
    status: 200,
    headers: {
      "Content-Type": source.headers.get("content-type")?.split(";")[0] || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeAttachmentFilename(filename)}"`,
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);

async function resolveInstagramShareUrl(
  rawUrl: string,
  fetcher: typeof fetch,
): Promise<string> {
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { return rawUrl; }
  if (
    parsed.protocol !== "https:" ||
    !INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase()) ||
    !/^\/share\/[\w-]+\/?$/.test(parsed.pathname)
  ) return rawUrl;

  try {
    const response = await fetcher(parsed.href, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; TrackFoundry/1.0)",
      },
    });
    const candidates = [response.url];
    const html = await response.text();
    for (const tag of html.match(/<(?:link|meta)\b[^>]*>/gi) ?? []) {
      const attr = (name: string) =>
        new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']+)[\"']", "i")
          .exec(tag)?.[1]?.replace(/&amp;/g, "&");
      const rel = attr("rel")?.toLowerCase();
      const property = attr("property")?.toLowerCase();
      const name = attr("name")?.toLowerCase();
      if (rel === "canonical" || property === "og:url" || name === "twitter:url") {
        const value = attr("href") || attr("content");
        if (value) candidates.push(value);
      }
    }
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        const resolved = new URL(candidate, parsed.origin);
        if (
          resolved.protocol === "https:" &&
          INSTAGRAM_HOSTS.has(resolved.hostname.toLowerCase()) &&
          socialPlatform(resolved.href) === "Instagram" &&
          (/^\/(?:stories\/[A-Za-z0-9._]+(?:\/\d+)?|p\/[A-Za-z0-9_-]+|reel\/[A-Za-z0-9_-]+|tv\/[A-Za-z0-9_-]+)\/?$/i.test(resolved.pathname))
        ) return resolved.href;
      } catch {
        // Ignore malformed redirect or metadata candidates.
      }
    }
  } catch {
    // Instagram may block anonymous redirects.
  }
  return rawUrl;
}

export async function handleShortcutRequest(
  request: Request,
  options: {
    endpoint?: string;
    key?: string;
    fetcher?: typeof fetch;
    workerEnv?: unknown;
  } = {},
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Método não suportado. Use GET ou POST." }, 405);
  }

  if (isRateLimited(request)) {
    return jsonResponse({ ok: false, error: "Muitas solicitações. Tente novamente em um minuto." }, 429);
  }

  const reqUrl = new URL(request.url);
  let rawMediaUrl = reqUrl.searchParams.get("url")?.trim() || "";
  let rawFormat = (reqUrl.searchParams.get("format")?.trim() || "auto").toLowerCase();
  let wantDownload = ["1", "true", "yes"].includes(
    (reqUrl.searchParams.get("download") || "").toLowerCase(),
  );
  let rawIndex = Number.parseInt(reqUrl.searchParams.get("index") || "0", 10);
  let iosClientMode = ["1", "true", "yes"].includes(
    (reqUrl.searchParams.get("shortcut") || "").toLowerCase(),
  );

  if (request.method === "POST") {
    try {
      const body = (await request.json()) as {
        url?: unknown;
        format?: unknown;
        download?: unknown;
        index?: unknown;
        shortcut?: unknown;
      };
      if (typeof body.url === "string") rawMediaUrl = body.url.trim();
      if (typeof body.format === "string") rawFormat = body.format.trim().toLowerCase();
      if (body.download === true || body.download === "1" || body.download === "true") {
        wantDownload = true;
      }
      if (typeof body.index === "number" && Number.isInteger(body.index) && body.index >= 0) {
        rawIndex = body.index;
      }
      if (body.shortcut === true || body.shortcut === "1" || body.shortcut === "true") {
        iosClientMode = true;
      }
    } catch {
      return jsonResponse({ ok: false, error: "JSON inválido no corpo da requisição." }, 400);
    }
  }

  const errorStatus = (httpStatus: number) => (iosClientMode ? 200 : httpStatus);

  if (!rawMediaUrl) {
    return jsonResponse({
      ok: true,
      service: "TrackFoundry Shortcut API",
      platforms: SOCIAL_PLATFORMS,
      formats: ["auto", "video", "audio", "photo"],
      usage: {
        json: `${reqUrl.origin}/api/shortcut?url=<LINK>&format=auto`,
        directFile: `${reqUrl.origin}/api/shortcut?url=<LINK>&format=auto&download=1`,
      },
    });
  }

  const fetcher = options.fetcher ?? fetch;
  const extractedUrl = extractSharedUrl(rawMediaUrl);
  let expandedUrl = await resolveInstagramShareUrl(extractedUrl, fetcher);
  let shareFailureReason: string | null = null;
  if (expandedUrl === extractedUrl) {
    try {
      if (new URL(extractedUrl).pathname.startsWith("/share/")) {
        const { resolveInstagramShareLinkDetailed } = await import("./instagram-stories.server");
        const share = await resolveInstagramShareLinkDetailed(extractedUrl, fetcher, options.workerEnv);
        expandedUrl = share.url || expandedUrl;
        shareFailureReason = share.reason;
      }
    } catch {
      // Invalid input is handled by the normal platform validation below.
    }
  }
  if (
    expandedUrl === extractedUrl &&
    /^\/share\/[\w-]+\/?$/.test(new URL(extractedUrl).pathname)
  ) {
    return jsonResponse(
      {
        ok: false,
        platform: "Instagram",
        error: "O Instagram não revelou o destino deste link /share/. Abra o compartilhamento no aplicativo e copie o link direto do Story, Reel ou publicação. Links /share/ sem destino público não podem ser convertidos automaticamente." +
          (shareFailureReason ? " Detalhe técnico: " + shareFailureReason : ""),
      },
      errorStatus(422),
    );
  }
  const cleanUrl = sanitizeDirectMediaUrl(expandedUrl);
  const platform = socialPlatform(cleanUrl);
  if (!platform) {
    return jsonResponse(
      {
        ok: false,
        error: "Link inválido ou plataforma ainda não suportada pelo TrackFoundry.",
      },
      errorStatus(400),
    );
  }

  if (!["auto", "video", "audio", "photo"].includes(rawFormat)) {
    return jsonResponse(
      { ok: false, error: "Formato inválido. Use auto, video, audio ou photo." },
      errorStatus(400),
    );
  }

  const targetFormat: DirectFormat =
    rawFormat === "auto" ? inferFormatForUrl(cleanUrl, platform) : (rawFormat as DirectFormat);

  if (!PLATFORM_CAPABILITIES[platform].formats.includes(targetFormat)) {
    return jsonResponse(
      { ok: false, error: `Formato ${targetFormat} não disponível para ${platform}.` },
      errorStatus(400),
    );
  }

  const configuredResolver = getMediaResolverConfig();
  const endpoint = options.endpoint ?? configuredResolver.endpoint;
  const key = options.key ?? configuredResolver.key;
  const instagramPath = new URL(cleanUrl).pathname;
  const storySegments = instagramPath.split("/").filter(Boolean);
  const isInstagramStory = storySegments[0] === "stories" && storySegments.length >= 2 && storySegments[1] !== "highlights" && (storySegments.length === 2 || (storySegments.length === 3 && /^\d+$/.test(storySegments[2] || "")));
  let items: ResolvedMediaItem[] = [];
  let resolvedError: string | null = null;

  if (platform === "Instagram" && isInstagramStory) {
    const { resolveInstagramStories } = await import("./instagram-stories.server");
    const storyResult = await resolveInstagramStories(cleanUrl, fetcher, options.workerEnv);
    items = storyResult.items;
    resolvedError = storyResult.error;
  } else {
    const resolved = await resolveDirectMedia(
      { url: cleanUrl, format: targetFormat },
      { ...(endpoint ? { endpoint } : {}), ...(key ? { key } : {}) },
      fetcher,
    );
    resolvedError = resolved.error;
    items = resolved.files?.length
      ? resolved.files.map((item) => ({
          ...item,
          kind: inferMediaKind(item.url, undefined, undefined, item.kind),
        }))
      : resolved.file
        ? [{
            ...resolved.file,
            kind: inferMediaKind(resolved.file.url, resolved.file.filename, undefined, targetFormat),
          }]
        : [];
  }

  // Instagram's resolver can return only the cover (or fail entirely) for
  // GraphSidecar carousels. Read individual media URLs from the public embed
  // as a fallback so mixed carousels expose every item of the requested type.
  if (platform === "Instagram" && /^\/p\//.test(new URL(cleanUrl).pathname)) {
    const carouselItems = await fetchInstagramCarouselItems(cleanUrl, fetcher);
    const matchingCarouselItems = carouselItems.filter((item) => item.kind === targetFormat);
    const currentMatchingItems = items.filter((item) => item.kind === targetFormat);
    if (matchingCarouselItems.length > currentMatchingItems.length) {
      const shortcode = new URL(cleanUrl).pathname.split("/").filter(Boolean).at(-1) || "post";
      items = matchingCarouselItems.map((item, index) => {
        const pathname = new URL(item.url).pathname;
        const extension = pathname.match(/\.(jpe?g|png|webp|gif|mp4|mov|webm)$/i)?.[1]?.toLowerCase() || (item.kind === "photo" ? "jpg" : "mp4");
        return {
          url: item.url,
          filename: `instagram_${shortcode}_${index + 1}.${extension === "jpeg" ? "jpg" : extension}`,
          kind: item.kind,
        };
      });
    }
  }

  // The website also offers the Instagram preview image when the resolver
  // returns only a video (or no downloadable photo). Mirror that behavior in
  // the iOS API so choosing "Foto" on a Reel downloads its cover instead of
  // returning the Reel MP4 under a .jpg filename.
  if (!isInstagramStory && targetFormat === "photo" && !items.some((item) => item.kind === "photo")) {
    const preview = await fetchMediaPreview(cleanUrl, fetcher);
    if (preview?.thumbnail) {
      items = [{
        url: preview.thumbnail,
        filename: `instagram_${new URL(cleanUrl).pathname.split("/").filter(Boolean).at(-1) || "media"}.jpg`,
        kind: "photo",
      }];
    }
  }

  // Enforce the requested format at the final API boundary. This protects
  // both legacy shortcuts (format=auto) and the newer format selector.
  items = items.filter((item) => item.kind === targetFormat);

  const itemIndex =
    Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < items.length ? rawIndex : 0;
  const primary = items[itemIndex] ?? items[0];
  if (!primary || primary.kind !== targetFormat) {
    return jsonResponse(
      {
        ok: false,
        platform,
        error: targetFormat === "photo"
          ? "Não foi possível encontrar uma foto ou capa disponível nesta publicação."
          : resolvedError || "Não foi possível preparar esta mídia no momento.",
      },
      errorStatus(422),
    );
  }

  if (wantDownload) {
    // Cobalt's alwaysProxy response is a same-origin /tunnel URL. Stream it
    // through this API so iOS Shortcuts receives file bytes plus a stable name.
    if (isResolverTunnelUrl(primary.url, endpoint)) {
      try {
        const tunnelRes = await fetcher(primary.url, {
          signal: AbortSignal.timeout(70000),
          redirect: "manual",
          referrerPolicy: "no-referrer",
        });
        if (tunnelRes.ok && tunnelRes.body) {
          const contentType = (tunnelRes.headers.get("content-type") || "").split(";")[0].toLowerCase();
          // The tunnel's bytes are authoritative too: never send image bytes to
          // Shortcuts as a video just because the provider supplied an .mp4 name.
          const mimeMismatch =
            (targetFormat === "video" && contentType.startsWith("image/")) ||
            (targetFormat === "audio" && (contentType.startsWith("image/") || contentType.startsWith("video/"))) ||
            (targetFormat === "photo" && contentType && !contentType.startsWith("image/"));
          if (mimeMismatch) {
            return jsonResponse(
              { ok: false, platform, error: "O serviço retornou um arquivo de tipo diferente do selecionado. Nenhum arquivo foi enviado." },
              errorStatus(502),
            );
          }
          return attachmentResponse(tunnelRes, primary.filename);
        }
      } catch {
        // The resolver can issue expiring tunnel URLs. Re-resolution on the
        // next Shortcut retry creates a fresh URL; never return a false file.
      }
      return jsonResponse(
        { ok: false, platform, error: "O link de download expirou. Tente novamente." },
        errorStatus(502),
      );
    }
    if (isProxyableMediaCdn(primary.url)) {
      try {
        const cdnRes = await fetcher(primary.url, {
          signal: AbortSignal.timeout(15000),
          referrerPolicy: "no-referrer",
        });
        if (cdnRes.ok) {
          const contentType = cdnRes.headers.get("content-type") || "application/octet-stream";
          const contentLength = Number(cdnRes.headers.get("content-length") || 0);
          if (contentLength <= MAX_SHORTCUT_PROXY_BYTES) {
            const bytes = await cdnRes.arrayBuffer();
            if (bytes.byteLength > 0 && bytes.byteLength <= MAX_SHORTCUT_PROXY_BYTES) {
              return attachmentResponse(new Response(bytes, { headers: { "Content-Type": contentType } }), primary.filename);
            }
          }
        }
      } catch {
        /* fall through to redirect */
      }
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: primary.url,
        "Cache-Control": "no-store",
        ...CORS_HEADERS,
      },
    });
  }

  const downloadUrl = resolveDownloadUrl(reqUrl.origin, cleanUrl, targetFormat, itemIndex);
  return jsonResponse({
    ok: true,
    platform,
    format: targetFormat,
    kind: primary.kind,
    url: primary.url,
    downloadUrl,
    filename: primary.filename,
    items: items.map((item, idx) => ({
      url: item.url,
      filename: item.filename,
      kind: item.kind,
      downloadUrl: resolveDownloadUrl(reqUrl.origin, cleanUrl, targetFormat, idx),
    })),
  });
}
