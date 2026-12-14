import {
  directMediaSchema,
  inferMediaKind,
  parseResolvedFile,
  socialPlatform,
  type DirectMediaInput,
  type DirectMediaResult,
  type ResolvedMediaItem,
} from "./direct-media";
import { buildPinterestResolvedItems, extractPinterestPinMedia } from "./pinterest.server";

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
  const data = directMediaSchema.parse(input);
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
      redirect: "error",
      signal: AbortSignal.timeout(70000),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(config.key ? { Authorization: `Api-Key ${config.key}` } : {}),
      },
      body: JSON.stringify({
        url: data.url,
        downloadMode: data.format === "audio" ? "audio" : "auto",
        audioFormat: "mp3",
        audioBitrate: "128",
        videoQuality: "720",
        youtubeVideoCodec: "h264",
        youtubeVideoContainer: "mp4",
        allowH265: false,
        alwaysProxy: true,
        localProcessing: "disabled",
        filenameStyle: "pretty",
      }),
    });
    if (!response.ok) {
      const directFallback = await resolveDirectFallback(data, request);
      if (directFallback) return directFallback;
      const code = await response.text().then((t) => {
        try {
          return String(JSON.parse(t)?.error?.code ?? "");
        } catch {
          return "";
        }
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
            "Não foi possível baixar este link. Ele pode estar privado, removido ou bloqueado pela plataforma.",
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
      const kind = inferMediaKind(parsedRedirect.href, json.filename, undefined, data.format);
      const ext = kind === "photo" ? "jpg" : kind === "audio" ? "mp3" : "mp4";
      const safeName =
        typeof json.filename === "string" && json.filename.trim()
          ? [...json.filename.trim()]
              .map((ch) => (ch === "\\" || ch === "/" || ch.charCodeAt(0) < 32 ? "_" : ch))
              .join("")
          : `media_${Date.now()}.${ext}`;
      return {
        file: { url: parsedRedirect.href, filename: safeName },
        files: [{ url: parsedRedirect.href, filename: safeName, kind }],
        error: null,
      };
    }
    if (json.status === "picker" && Array.isArray(json.picker) && json.picker.length > 0) {
      const items: ResolvedMediaItem[] = json.picker
        .filter((item): item is { type?: string; url: string } => {
          if (typeof item?.url !== "string" || !item.url) return false;
          try {
            const parsedUrl = new URL(item.url);
            return parsedUrl.protocol === "https:" && !parsedUrl.username && !parsedUrl.password;
          } catch {
            return false;
          }
        })
        .map((item, idx) => {
          const kind = inferMediaKind(item.url, undefined, item.type, data.format);
          const ext = kind === "photo" ? "jpg" : kind === "audio" ? "mp3" : "mp4";
          return {
            url: item.url,
            filename: `media_${Date.now()}${idx > 0 ? `_${idx + 1}` : ""}.${ext}`,
            kind,
          };
        });
      const chosen =
        data.format === "photo" ? items.filter((item) => item.kind === "photo") : items;
      if (chosen[0]) {
        return {
          file: { url: chosen[0].url, filename: chosen[0].filename },
          files: chosen,
          error: null,
        };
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
  } catch {
    const directFallback = await resolveDirectFallback(data, request);
    if (directFallback) return directFallback;
    return {
      file: null,
      error:
        "Não foi possível preparar este arquivo. O link pode estar privado, bloqueado ou indisponível. Sua lista do Pen Drive não mudou.",
    };
  }
}
