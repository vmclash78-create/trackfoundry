import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDownToLine,
  Check,
  Film,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Music2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  directMediaSchema,
  inferFormatForUrl,
  inferMediaKind,
  isProxyableMediaCdn,
  isTunnelMediaUrl,
  PLATFORM_CAPABILITIES,
  sanitizeDirectMediaUrl,
  SOCIAL_PLATFORMS,
  socialPlatform,
  sanitizeDirectFilename,
  type DirectFormat,
  type DirectMediaInput,
  type MediaKind,
} from "@/lib/direct-media";
import {
  previewDirectMediaFn,
  proxyMediaBlobFn,
  resolveDirectMediaFn,
} from "@/lib/direct-media.functions";
import { IosShortcutGuide } from "@/components/ios-shortcut-guide";

type PreparedFile = {
  url: string;
  filename: string;
  kind: MediaKind;
  isBlob: boolean;
  thumb?: string;
};

const WORKFLOW_STEPS = [
  { num: "01", title: "Cole o link", detail: "Reconhecimento automático de 10 redes" },
  { num: "02", title: "Escolha o tipo", detail: "Vídeo MP4, Áudio MP3 ou Foto" },
  { num: "03", title: "Prévia e download", detail: "Confira na hora antes de salvar" },
] as const;

const FORMAT_OPTIONS: ReadonlyArray<{
  value: DirectFormat;
  label: string;
  sub: string;
  Icon: typeof Film;
}> = [
  { value: "video", label: "Vídeo MP4", sub: "Vídeo com áudio", Icon: Film },
  { value: "audio", label: "Áudio MP3", sub: "Som extraído pronto", Icon: Music2 },
  { value: "photo", label: "Foto / Imagem", sub: "Foto ou carrossel", Icon: ImageIcon },
];

async function resolveAsBlobUrl(
  url: string,
  kind: MediaKind,
  signal: AbortSignal,
): Promise<{ blobUrl: string; detectedKind: MediaKind } | null> {
  try {
    const response = await fetch(url, { referrerPolicy: "no-referrer", signal });
    if (!response.ok) return null;
    const rawBlob = await response.blob();
    signal.throwIfAborted();
    const detectedKind: MediaKind = rawBlob.type.startsWith("image/")
      ? "photo"
      : rawBlob.type.startsWith("audio/")
        ? "audio"
        : rawBlob.type.startsWith("video/")
          ? "video"
          : kind;
    const fallbackType =
      detectedKind === "audio"
        ? "audio/mpeg"
        : detectedKind === "photo"
          ? "image/jpeg"
          : "video/mp4";
    const typedBlob = new Blob([rawBlob], {
      type: rawBlob.type || fallbackType,
    });
    return { blobUrl: URL.createObjectURL(typedBlob), detectedKind };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

function base64ToBlobUrl(
  base64: string,
  contentType: string,
): { blobUrl: string; detectedKind: MediaKind } {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const detectedKind: MediaKind = contentType.startsWith("image/")
    ? "photo"
    : contentType.startsWith("audio/")
      ? "audio"
      : "video";
  return {
    blobUrl: URL.createObjectURL(new Blob([bytes], { type: contentType })),
    detectedKind,
  };
}

function normalizeFilenameForKind(filename: string, kind: MediaKind): string {
  if (kind === "photo" && /\.(mp4|mov|webm)$/i.test(filename)) {
    return filename.replace(/\.(mp4|mov|webm)$/i, ".jpg");
  }
  return filename;
}

export function DirectDownload({
  initialUrl,
  initialFormat,
}: {
  initialUrl?: string | undefined;
  initialFormat?: DirectFormat | undefined;
} = {}) {
  const [url, setUrl] = useState(() => initialUrl?.trim() || "");
  const [format, setFormat] = useState<DirectMediaInput["format"]>(() => {
    const trimmed = initialUrl?.trim() || "";
    const detected = trimmed ? socialPlatform(trimmed) : null;
    if (detected) {
      if (initialFormat && PLATFORM_CAPABILITIES[detected].formats.includes(initialFormat)) {
        return initialFormat;
      }
      return inferFormatForUrl(trimmed, detected);
    }
    return initialFormat || "video";
  });
  const [validation, setValidation] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [preparedItems, setPreparedItems] = useState<PreparedFile[]>([]);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const activeBlobUrls = useRef<string[]>([]);
  const prepareAbort = useRef<AbortController | null>(null);
  const requestSeq = useRef(0);
  const lastDetectedUrl = useRef("");
  const resolve = useServerFn(resolveDirectMediaFn);
  const proxyMediaBlob = useServerFn(proxyMediaBlobFn);
  const fetchPreview = useServerFn(previewDirectMediaFn);
  const preview = useMutation({
    mutationFn: (link: string) => fetchPreview({ data: { url: link } }),
  });
  const { mutate: loadPreview, reset: clearPreview } = preview;

  const replaceBlobUrls = useCallback((nextBlobUrls: string[]) => {
    const keep = new Set(nextBlobUrls);
    for (const previous of activeBlobUrls.current) {
      if (!keep.has(previous)) URL.revokeObjectURL(previous);
    }
    activeBlobUrls.current = nextBlobUrls;
  }, []);

  useEffect(() => {
    return () => {
      prepareAbort.current?.abort();
      replaceBlobUrls([]);
    };
  }, [replaceBlobUrls]);

  const prepareMedia = useCallback(
    async (link: string, targetFormat: DirectMediaInput["format"]) => {
      const parsed = directMediaSchema.safeParse({ url: link, format: targetFormat });
      if (!parsed.success) return;

      prepareAbort.current?.abort();
      const abort = new AbortController();
      prepareAbort.current = abort;
      const seq = ++requestSeq.current;

      setPreparing(true);
      setPreparedItems([]);
      setResolveError(null);

      try {
        let items: Array<{ url: string; filename: string; kind: MediaKind; thumb?: string }> = [];
        const fallback = await resolve({ data: parsed.data });
        if (abort.signal.aborted || seq !== requestSeq.current) return;
        if (fallback.files?.length) {
          items = fallback.files;
        } else if (fallback.file) {
          items = [
            {
              ...fallback.file,
              kind: inferMediaKind(
                fallback.file.url,
                fallback.file.filename,
                undefined,
                parsed.data.format,
              ),
            },
          ];
        } else {
          setResolveError(fallback.error || "Não foi possível preparar este arquivo. Tente novamente.");
          return;
        }

        if (abort.signal.aborted || seq !== requestSeq.current) return;

        if (
          parsed.data.format === "photo" &&
          items.every((item) => item.kind !== "photo") &&
          preview.data?.preview?.thumbnail
        ) {
          const coverUrl = preview.data.preview.thumbnail;
          items = [{
            url: coverUrl,
            filename: sanitizeDirectFilename(undefined, "photo", coverUrl),
            kind: "photo",
          }];
        }

        const resolvedList: PreparedFile[] = [];
        const createdBlobs: string[] = [];

        for (const item of items) {
          let blobResult = await resolveAsBlobUrl(item.url, item.kind, abort.signal);
          if (!blobResult && !abort.signal.aborted && isProxyableMediaCdn(item.url)) {
            try {
              const proxied = await proxyMediaBlob({ data: { url: item.url } });
              if (proxied && !abort.signal.aborted && seq === requestSeq.current) {
                blobResult = base64ToBlobUrl(proxied.base64, proxied.contentType);
              }
            } catch {
              /* fall back to direct URL below */
            }
          }
          if (abort.signal.aborted || seq !== requestSeq.current) {
            for (const urlToRevoke of createdBlobs) URL.revokeObjectURL(urlToRevoke);
            if (blobResult) URL.revokeObjectURL(blobResult.blobUrl);
            return;
          }

          if (blobResult) {
            createdBlobs.push(blobResult.blobUrl);
            resolvedList.push({
              url: blobResult.blobUrl,
              filename: normalizeFilenameForKind(item.filename, blobResult.detectedKind),
              kind: blobResult.detectedKind,
              isBlob: true,
              ...(item.thumb ? { thumb: item.thumb } : {}),
            });
          } else if (isTunnelMediaUrl(item.url)) {
            for (const urlToRevoke of createdBlobs) URL.revokeObjectURL(urlToRevoke);
            setResolveError(
              `O navegador não conseguiu baixar o arquivo de ${new URL(item.url).origin}. Se o Chrome estiver bloqueando o subdomínio .onrender.com, use um domínio próprio no servidor Cobalt.`,
            );
            return;
          } else {
            resolvedList.push({
              url: item.url,
              filename: item.filename,
              kind: item.kind,
              isBlob: false,
              ...(item.thumb ? { thumb: item.thumb } : {}),
            });
          }
        }

        if (
          parsed.data.format === "photo" &&
          resolvedList.length > 0 &&
          resolvedList.every((entry) => entry.kind !== "photo")
        ) {
          replaceBlobUrls(createdBlobs);
          setPreparedItems(resolvedList);
          return;
        }

        replaceBlobUrls(createdBlobs);
        setPreparedItems(resolvedList);
      } catch (error) {
        if (abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError"))
          return;
        const message = error instanceof Error ? error.message : String(error);
        const lowerMessage = message.toLowerCase();
        const userMessage =
          /timeout|timed out|aborterror/i.test(message)
            ? "A consulta ao servidor de extração expirou. Tente novamente."
            : /failed to fetch|networkerror|load failed/i.test(message)
              ? "Não foi possível conectar ao TrackFoundry. Verifique sua conexão e tente novamente."
              : /401|403|unauthorized|forbidden/i.test(message)
                ? "O servidor de extração recusou a solicitação (acesso não autorizado)."
                : /500|502|503|504/i.test(message)
                  ? "O servidor de extração está temporariamente indisponível."
                  : message.length > 0 && message.length < 240
                    ? `Falha ao consultar o servidor: ${message}`
                    : "Falha ao consultar o servidor de extração. Tente novamente.";
        console.error("[TrackFoundry] direct download request failed", {
          message: message.slice(0, 500),
        });
        setResolveError(userMessage);
      } finally {
        if (seq === requestSeq.current) {
          setPreparing(false);
        }
      }
    },
    [resolve, proxyMediaBlob, replaceBlobUrls, preview.data?.preview?.thumbnail],
  );

  const platform = socialPlatform(url.trim());
  const capability = platform ? PLATFORM_CAPABILITIES[platform] : null;

  const handleUrlChange = (nextUrl: string) => {
    setUrl(nextUrl);
    setValidation(null);
    const trimmed = nextUrl.trim();
    const nextPlatform = socialPlatform(trimmed);
    if (nextPlatform && trimmed !== lastDetectedUrl.current) {
      lastDetectedUrl.current = trimmed;
      const suggested = inferFormatForUrl(trimmed, nextPlatform);
      const allowed = PLATFORM_CAPABILITIES[nextPlatform].formats;
      if (suggested !== format && (!allowed.includes(format) || suggested !== "video")) {
        setFormat(suggested);
      }
    } else if (!trimmed) {
      lastDetectedUrl.current = "";
    }
  };

  useEffect(() => {
    const link = url.trim();
    setThumbFailed(false);
    clearPreview();
    if (!socialPlatform(link)) return;
    const timer = window.setTimeout(() => loadPreview(sanitizeDirectMediaUrl(link)), 400);
    return () => window.clearTimeout(timer);
  }, [url, loadPreview, clearPreview]);

  useEffect(() => {
    const link = url.trim();
    prepareAbort.current?.abort();
    requestSeq.current++;
    setPreparedItems([]);
    setResolveError(null);
    if (!link) {
      setValidation(null);
      setPreparing(false);
      return;
    }
    if (!socialPlatform(link)) {
      setPreparing(false);
      return;
    }
    setValidation(null);
    const timer = window.setTimeout(() => {
      void prepareMedia(link, format);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [url, format, prepareMedia]);

  const card = preview.data?.preview;
  const preparedFile = preparedItems[0] ?? null;
  const isMultiGallery = preparedItems.length > 1;
  const isPreparedAudio = preparedFile?.kind === "audio";
  const isPreparedPhoto = preparedFile?.kind === "photo";

  const triggerDownloadAll = () => {
    preparedItems.forEach((item, index) => {
      window.setTimeout(() => {
        const anchor = document.createElement("a");
        anchor.href = item.url;
        anchor.download = item.filename;
        if (!item.isBlob) {
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
        }
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }, index * 450);
    });
  };

  return (
    <section aria-label="Download direto" className="mx-auto max-w-2xl py-2 sm:py-6">
      <div className="sf-reveal mb-6 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00DFA5]/35 bg-[#075A43]/20 px-3 py-1 text-[11px] font-medium text-[#00E5A8]">
          <Sparkles className="size-3 text-[#00E5A8]" />
          Download direto · Redes sociais
        </span>
        <h2 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          Cole o link.{" "}
          <span className="bg-gradient-to-r from-[#00E5A8] to-[#00DFA5] bg-clip-text text-transparent">
            Escolha o arquivo.
          </span>
        </h2>
        <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-muted-foreground">
          Baixe vídeos, fotos ou áudios direto de qualquer link público — rápido, com prévia na hora
          e sem precisar montar lista.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
          {SOCIAL_PLATFORMS.map((item) => {
            const active = platform === item;
            return (
              <span
                key={item}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                  active
                    ? "border-[#00DFA5]/75 bg-[#075A43]/30 text-foreground shadow-[0_0_20px_rgba(0,190,139,0.16)]"
                    : "border-[#29443C]/90 bg-[#0B1915]/75 text-muted-foreground"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${active ? "bg-[#00E5A8] shadow-[0_0_8px_#00E5A8]" : "bg-[#00E5A8]/35"}`}
                />
                {item}
              </span>
            );
          })}
        </div>
      </div>

      <div className="sf-reveal sf-delay-1 sf-panel-elevated rounded-2xl p-5 sm:p-7">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const link = url.trim();
            const parsed = directMediaSchema.safeParse({ url: link, format });
            if (!parsed.success) {
              setValidation(
                "Cole um link público válido (YouTube, TikTok, Instagram, Twitter/X, Pinterest, Reddit, SoundCloud, Facebook, Twitch ou Vimeo).",
              );
              return;
            }
            setValidation(null);
            if (!preparing && !preparedItems.length) {
              void prepareMedia(link, format);
            }
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="direct-url"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Link da mídia (vídeo, foto ou áudio)
            </label>
            {platform && capability && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#00E5A8]">
                <Check className="size-3 text-[#00E5A8]" />
                {platform} · {capability.label}
              </span>
            )}
          </div>

          <div className="relative">
            <Link2
              className={`pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 transition-colors ${
                platform ? "text-[#00E5A8]" : "text-muted-foreground"
              }`}
            />
            <input
              id="direct-url"
              aria-label="Link do vídeo"
              type="url"
              required
              maxLength={2000}
              className="sf-input pl-10 pr-10"
              placeholder="Cole aqui o link do vídeo, foto ou música…"
              value={url}
              onChange={(event) => handleUrlChange(event.target.value)}
            />
            {url && (
              <button
                type="button"
                aria-label="Limpar link"
                onClick={() => handleUrlChange("")}
                className="absolute right-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <p className="mt-2.5 text-xs text-muted-foreground">
            Ao colar, o sistema reconhece a rede e ajusta os formatos disponíveis automaticamente.
          </p>

          {preview.isPending && !card && !preparedFile && (
            <div className="sf-well mt-5 flex items-center gap-3 rounded-xl px-4 py-3.5 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin text-[#00E5A8]" />
              Carregando prévia…
            </div>
          )}

          {((card && !preview.isPending) || preparedFile) && (
            <div className="sf-fade sf-well mt-5 overflow-hidden rounded-xl">
              {isMultiGallery ? (
                <div className="grid grid-cols-2 gap-2 bg-black/40 p-2.5 sm:grid-cols-3">
                  {preparedItems.map((item, idx) => (
                    <div
                      key={`${item.url}-${idx}`}
                      className="group relative overflow-hidden rounded-lg border border-border/70 bg-card/80"
                    >
                      {item.kind === "photo" ? (
                        <img
                          src={item.url}
                          alt={`Mídia ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="aspect-square w-full object-cover"
                        />
                      ) : (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          poster={item.thumb}
                          src={item.url}
                          className="aspect-square w-full bg-black object-cover"
                        />
                      )}
                      <a
                        href={item.url}
                        download={item.filename}
                        {...(item.isBlob ? {} : { target: "_blank" })}
                        rel="noopener noreferrer"
                        referrerPolicy="no-referrer"
                        className="flex items-center justify-center gap-1.5 border-t border-border/70 bg-secondary/80 px-2 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                      >
                        <ArrowDownToLine className="size-3" />
                        <span>Salvar {String(idx + 1).padStart(2, "0")}</span>
                      </a>
                    </div>
                  ))}
                </div>
              ) : preparedFile && isPreparedPhoto ? (
                <img
                  src={preparedFile.url}
                  alt={card?.title || `Foto de ${platform || "mídia"}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[420px] w-full bg-black/40 object-contain"
                />
              ) : preparedFile && !isPreparedAudio ? (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={card?.thumbnail && !thumbFailed ? card.thumbnail : undefined}
                  src={preparedFile.url}
                  className="aspect-video w-full bg-black object-contain"
                />
              ) : card?.thumbnail && !thumbFailed ? (
                <img
                  src={card.thumbnail}
                  alt={`Capa de ${card.title}`}
                  referrerPolicy="no-referrer"
                  className="aspect-video w-full object-cover"
                  onError={() => setThumbFailed(true)}
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center bg-[#0A1512]">
                  {format === "photo" ? (
                    <ImageIcon className="size-8 text-[#00E5A8]" />
                  ) : format === "audio" ? (
                    <Music2 className="size-8 text-[#00E5A8]" />
                  ) : (
                    <Film className="size-8 text-[#00E5A8]" />
                  )}
                </div>
              )}
              {preparedFile && isPreparedAudio && (
                <div className="border-t border-border/80 bg-card/60 px-4 py-3">
                  <audio controls preload="metadata" src={preparedFile.url} className="w-full" />
                </div>
              )}
              <div className="flex items-start justify-between gap-3 border-t border-border/70 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-semibold">
                    {card?.title || (platform ? `Mídia do ${platform}` : preparedFile?.filename)}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {card
                      ? [card.platform, card.author].filter(Boolean).join(" · ")
                      : platform || "Pronto para baixar"}
                  </p>
                </div>
                <span className="shrink-0 rounded-md border border-border/80 bg-secondary/80 px-2 py-0.5 font-mono text-[11px] font-medium uppercase text-primary">
                  {isMultiGallery
                    ? `${preparedItems.length} itens`
                    : isPreparedPhoto || format === "photo"
                      ? "FOTO"
                      : isPreparedAudio || format === "audio"
                        ? "MP3"
                        : "MP4"}
                </span>
              </div>
            </div>
          )}

          <fieldset className="mt-6">
            <legend className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              O que você quer baixar?
            </legend>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {FORMAT_OPTIONS.map(({ value, label, sub, Icon }) => {
                const supported = !capability || capability.formats.includes(value);
                const active = format === value && supported;
                return (
                  <button
                    type="button"
                    key={value}
                    disabled={!supported}
                    aria-pressed={active}
                    onClick={() => {
                      setFormat(value);
                      setValidation(null);
                    }}
                    className={`group relative flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-all active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 sm:flex-col sm:items-start sm:gap-2 sm:p-3.5 ${
                      active
                        ? "sf-card-selected"
                        : "border-[#29443C]/75 bg-[#0A1512]/85 text-muted-foreground hover:border-[#00DFA5]/45 hover:bg-[#0B1915] hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        active
                          ? "border-[#00E5A8]/45 bg-[#00B982]/25 text-[#00E5A8]"
                          : "border-[#29443C]/80 bg-[#0B1915] text-muted-foreground group-hover:text-[#00E5A8]"
                      }`}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-tight">{label}</span>
                      <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">
                        {supported ? sub : `Indisponível no ${platform}`}
                      </span>
                    </span>
                    {active && (
                      <Check className="size-4 shrink-0 text-[#00E5A8] sm:absolute sm:right-3 sm:top-3" />
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>

        {(validation || resolveError) && (
          <div className="mt-5 space-y-3">
            <p
              role="alert"
              className="rounded-xl border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm leading-relaxed text-foreground"
            >
              {validation || resolveError}
            </p>
            {resolveError && platform && !preparing && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl"
                onClick={() => void prepareMedia(url.trim(), format)}
              >
                <RotateCcw />
                Tentar novamente
              </Button>
            )}
          </div>
        )}

        {preparing && (
          <Button type="button" disabled className="mt-6 h-12 w-full rounded-xl font-semibold">
            <LoaderCircle className="animate-spin" />
            {format === "video"
              ? "Carregando vídeo MP4…"
              : format === "audio"
                ? "Carregando áudio MP3…"
                : "Carregando foto/imagem…"}
          </Button>
        )}

        {preparedFile && !preparing && (
          <div className="sf-fade mt-6 rounded-xl border border-[#00DFA5]/45 bg-[#075A43]/18 p-4 shadow-[0_0_28px_rgba(0,190,139,0.12)]">
            {isMultiGallery ? (
              <Button
                type="button"
                onClick={triggerDownloadAll}
                className="sf-btn-electric h-auto min-h-12 w-full whitespace-normal rounded-xl py-3 font-semibold text-white"
              >
                <ArrowDownToLine className="shrink-0 text-white" />
                <span>Baixar todos os {preparedItems.length} arquivos</span>
              </Button>
            ) : (
              <Button
                asChild
                className="sf-btn-electric h-auto min-h-12 w-full whitespace-normal rounded-xl py-3 font-semibold text-white"
              >
                <a
                  href={preparedFile.url}
                  download={preparedFile.filename}
                  {...(preparedFile.isBlob ? {} : { target: "_blank" })}
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                >
                  <ArrowDownToLine className="shrink-0 text-white" />
                  <span className="break-all">Baixar {preparedFile.filename}</span>
                </a>
              </Button>
            )}
            <p className="mt-2.5 text-center text-xs text-muted-foreground">
              Se o arquivo abrir no celular, use Compartilhar → Salvar em Arquivos. O link é
              temporário.
            </p>
          </div>
        )}
      </div>

      <div className="sf-reveal sf-delay-2 mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {WORKFLOW_STEPS.map((step) => (
          <div key={step.num} className="sf-panel flex items-start gap-3 rounded-xl px-4 py-3.5">
            <span className="font-mono text-xs font-medium text-[#00E5A8]">{step.num}</span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">{step.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <IosShortcutGuide />

      <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground/85">
        Suporta apenas links de mídias públicas e autorizadas. Não acessa perfis privados.
      </p>
    </section>
  );
}
