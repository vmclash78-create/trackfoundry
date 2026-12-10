import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, Film, Link2, LoaderCircle, Music2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  directMediaSchema,
  isTunnelMediaUrl,
  requestClientDirectMedia,
  sanitizeDirectMediaUrl,
  socialPlatform,
  type DirectMediaInput,
} from "@/lib/direct-media";
import { previewDirectMediaFn, resolveDirectMediaFn } from "@/lib/direct-media.functions";

type PreparedFile = { url: string; filename: string; format: DirectMediaInput["format"] };

async function resolveAsBlobUrl(
  url: string,
  format: DirectMediaInput["format"],
  signal: AbortSignal,
): Promise<string | null> {
  try {
    const response = await fetch(url, { referrerPolicy: "no-referrer", signal });
    if (!response.ok) return null;
    const rawBlob = await response.blob();
    signal.throwIfAborted();
    const typedBlob = new Blob([rawBlob], {
      type: rawBlob.type || (format === "audio" ? "audio/mpeg" : "video/mp4"),
    });
    return URL.createObjectURL(typedBlob);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}

export function DirectDownload() {
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DirectMediaInput["format"]>("video");
  const [validation, setValidation] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [preparedFile, setPreparedFile] = useState<PreparedFile | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const activeBlobUrl = useRef<string | null>(null);
  const prepareAbort = useRef<AbortController | null>(null);
  const requestSeq = useRef(0);
  const resolve = useServerFn(resolveDirectMediaFn);

  const replaceBlobUrl = useCallback((nextBlobUrl: string | null) => {
    if (activeBlobUrl.current && activeBlobUrl.current !== nextBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl.current);
    }
    activeBlobUrl.current = nextBlobUrl;
  }, []);

  useEffect(() => {
    return () => {
      prepareAbort.current?.abort();
      replaceBlobUrl(null);
    };
  }, [replaceBlobUrl]);

  const prepareMedia = useCallback(
    async (link: string, targetFormat: DirectMediaInput["format"]) => {
      const parsed = directMediaSchema.safeParse({ url: link, format: targetFormat });
      if (!parsed.success) return;

      prepareAbort.current?.abort();
      const abort = new AbortController();
      prepareAbort.current = abort;
      const seq = ++requestSeq.current;

      setPreparing(true);
      setPreparedFile(null);
      setResolveError(null);

      try {
        let resolved: { url: string; filename: string } | null = null;
        try {
          resolved = await requestClientDirectMedia(
            { url: parsed.data.url, mode: parsed.data.format },
            fetch,
            abort.signal,
          );
        } catch (error) {
          if (abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
          const fallback = await resolve({ data: parsed.data });
          if (abort.signal.aborted || seq !== requestSeq.current) return;
          if (!fallback.file) {
            setResolveError(
              fallback.error || "Não foi possível preparar este arquivo. Tente novamente.",
            );
            return;
          }
          resolved = fallback.file;
        }

        if (abort.signal.aborted || seq !== requestSeq.current) return;

        const blobUrl = await resolveAsBlobUrl(resolved.url, parsed.data.format, abort.signal);
        if (abort.signal.aborted || seq !== requestSeq.current) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }

        if (blobUrl) {
          replaceBlobUrl(blobUrl);
          setPreparedFile({ url: blobUrl, filename: resolved.filename, format: parsed.data.format });
          return;
        }

        if (isTunnelMediaUrl(resolved.url)) {
          setResolveError(
            `O navegador não conseguiu baixar o arquivo de ${new URL(resolved.url).origin}. Se o Chrome estiver bloqueando o subdomínio .onrender.com, use um domínio próprio no servidor Cobalt.`,
          );
          return;
        }

        setPreparedFile({ url: resolved.url, filename: resolved.filename, format: parsed.data.format });
      } catch (error) {
        if (abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
        setResolveError("Não foi possível consultar o serviço. Tente novamente.");
      } finally {
        if (seq === requestSeq.current) {
          setPreparing(false);
        }
      }
    },
    [resolve, replaceBlobUrl],
  );

  const platform = socialPlatform(url.trim());
  const fetchPreview = useServerFn(previewDirectMediaFn);
  const preview = useMutation({ mutationFn: (link: string) => fetchPreview({ data: { url: link } }) });
  const { mutate: loadPreview, reset: clearPreview } = preview;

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
    setPreparedFile(null);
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
  const isPreparedAudio = preparedFile?.format === "audio";

  return (
    <section aria-label="Download direto" className="mx-auto max-w-2xl py-6 sm:py-10">
      <h2 className="font-display text-3xl font-semibold sm:text-4xl">Cole o link. Escolha o arquivo.</h2>
      <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">
        YouTube, TikTok e Instagram em uma área só. Sem lista, prefixo ou capa. O seu Pen Drive fica separado.
      </p>
      <form
        className="mt-8"
        onSubmit={(event) => {
          event.preventDefault();
          const link = url.trim();
          const parsed = directMediaSchema.safeParse({ url: link, format });
          if (!parsed.success) {
            setValidation("Cole um link de vídeo válido do YouTube, TikTok ou Instagram.");
            return;
          }
          setValidation(null);
          if (!preparing && !preparedFile) {
            void prepareMedia(link, format);
          }
        }}
      >
        <label htmlFor="direct-url" className="mb-2 block text-sm font-medium">
          Link do vídeo
        </label>
        <input
          id="direct-url"
          type="url"
          required
          maxLength={2000}
          className="sf-input"
          placeholder="Cole o link do YouTube, TikTok ou Instagram"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setValidation(null);
          }}
        />
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Link2 className="size-3.5 text-primary" />
          {platform ? `Link do ${platform} identificado` : "Links de vídeos públicos · Baixe apenas conteúdo autorizado"}
        </p>
        {preview.isPending && !card && !preparedFile && (
          <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Carregando prévia do vídeo…
          </div>
        )}
        {((card && !preview.isPending) || preparedFile) && (
          <div className="sf-fade mt-6 overflow-hidden rounded-xl border border-border bg-card">
            {preparedFile && !isPreparedAudio ? (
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
              <div className="flex aspect-video w-full items-center justify-center bg-secondary">
                <Film className="size-8 text-primary" />
              </div>
            )}
            {preparedFile && isPreparedAudio && (
              <div className="border-t border-border px-4 pt-3">
                <audio controls preload="metadata" src={preparedFile.url} className="w-full" />
              </div>
            )}
            <div className="p-4">
              <p className="line-clamp-2 text-sm font-semibold">
                {card?.title || (platform ? `Mídia do ${platform}` : preparedFile?.filename)}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {card
                  ? [card.platform, card.author].filter(Boolean).join(" · ")
                  : platform || "Pronto para baixar"}
              </p>
            </div>
          </div>
        )}
        <fieldset className="mt-7">
          <legend className="mb-3 text-sm font-medium">O que você quer baixar?</legend>
          <div className="grid grid-cols-2 gap-3">
            {(["video", "audio"] as const).map((value) => (
              <Button
                type="button"
                key={value}
                aria-pressed={format === value}
                variant={format === value ? "secondary" : "outline"}
                className="h-20 flex-col border border-border text-sm active:scale-[0.97]"
                onClick={() => {
                  setFormat(value);
                  setValidation(null);
                }}
              >
                {value === "video" ? <Film /> : <Music2 />}
                {value === "video" ? "Vídeo MP4" : "Áudio MP3"}
              </Button>
            ))}
          </div>
        </fieldset>
      </form>
      {(validation || resolveError) && (
        <div className="mt-5 space-y-3">
          <p role="alert" className="border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">
            {validation || resolveError}
          </p>
          {resolveError && platform && !preparing && (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              onClick={() => void prepareMedia(url.trim(), format)}
            >
              <RotateCcw />
              Tentar novamente
            </Button>
          )}
        </div>
      )}
      {preparing && (
        <Button type="button" disabled className="mt-6 h-12 w-full">
          <LoaderCircle className="animate-spin" />
          {format === "video" ? "Carregando vídeo MP4…" : "Carregando áudio MP3…"}
        </Button>
      )}
      {preparedFile && !preparing && (
        <div className="sf-fade mt-6 border-y border-border py-5">
          <Button asChild className="h-auto min-h-12 w-full whitespace-normal py-3">
            <a
              href={preparedFile.url}
              download={preparedFile.filename}
              {...(preparedFile.url.startsWith("blob:") ? {} : { target: "_blank" })}
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              <ArrowDownToLine className="shrink-0" />
              <span className="break-all">Baixar {preparedFile.filename}</span>
            </a>
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">
            Se o arquivo abrir no celular, use Compartilhar → Salvar em Arquivos. O link é temporário.
          </p>
        </div>
      )}
      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Teste de integração: os downloads dependem de um serviço autorizado configurado. Não acessamos contas privadas nem garantimos remoção de marcas d’água.
      </p>
    </section>
  );
}
