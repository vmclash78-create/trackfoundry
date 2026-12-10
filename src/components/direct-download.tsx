import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, Film, Link2, LoaderCircle, Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  directMediaSchema,
  isTunnelMediaUrl,
  requestClientDirectMedia,
  sanitizeDirectMediaUrl,
  socialPlatform,
  type DirectMediaInput,
  type DirectMediaResult,
} from "@/lib/direct-media";
import { previewDirectMediaFn, resolveDirectMediaFn } from "@/lib/direct-media.functions";

async function resolveAsBlobUrl(url: string, format: DirectMediaInput["format"]): Promise<string | null> {
  try {
    const response = await fetch(url, { referrerPolicy: "no-referrer" });
    if (!response.ok) return null;
    const rawBlob = await response.blob();
    const typedBlob = new Blob([rawBlob], {
      type: rawBlob.type || (format === "audio" ? "audio/mpeg" : "video/mp4"),
    });
    return URL.createObjectURL(typedBlob);
  } catch {
    return null;
  }
}

export function DirectDownload() {
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DirectMediaInput["format"]>("video");
  const [validation, setValidation] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const activeBlobUrl = useRef<string | null>(null);
  const resolve = useServerFn(resolveDirectMediaFn);

  const replaceBlobUrl = (nextBlobUrl: string | null) => {
    if (activeBlobUrl.current && activeBlobUrl.current !== nextBlobUrl) {
      URL.revokeObjectURL(activeBlobUrl.current);
    }
    activeBlobUrl.current = nextBlobUrl;
  };

  useEffect(() => () => replaceBlobUrl(null), []);

  const result = useMutation({
    mutationFn: async (data: DirectMediaInput): Promise<DirectMediaResult> => {
      let resolved: { url: string; filename: string } | null = null;
      try {
        resolved = await requestClientDirectMedia({
          url: data.url,
          mode: data.format,
        });
      } catch {
        const fallback = await resolve({ data });
        if (!fallback.file) return fallback;
        resolved = fallback.file;
      }

      const blobUrl = await resolveAsBlobUrl(resolved.url, data.format);
      if (blobUrl) {
        replaceBlobUrl(blobUrl);
        return { file: { url: blobUrl, filename: resolved.filename }, error: null };
      }

      if (isTunnelMediaUrl(resolved.url)) {
        return {
          file: null,
          error:
            "Não foi possível baixar o arquivo diretamente do resolvedor pelo navegador. Tente novamente ou use outro link.",
        };
      }

      return { file: resolved, error: null };
    },
  });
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
  const card = preview.data?.preview;
  const preparedFile = result.data?.file ?? null;
  const isPreparedAudio = Boolean(preparedFile && (format === "audio" || /\.mp3$/i.test(preparedFile.filename)));
  const reset = () => { result.reset(); setValidation(null); };
  return <section aria-label="Download direto" className="mx-auto max-w-2xl py-6 sm:py-10">
    <h2 className="font-display text-3xl font-semibold sm:text-4xl">Cole o link. Escolha o arquivo.</h2>
    <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">YouTube, TikTok e Instagram em uma área só. Sem lista, prefixo ou capa. O seu Pen Drive fica separado.</p>
    <form className="mt-8" onSubmit={(event) => {
      event.preventDefault();
      if (result.isPending || preparedFile) return;
      const parsed = directMediaSchema.safeParse({ url, format });
      if (!parsed.success) { setValidation("Cole um link de vídeo válido do YouTube, TikTok ou Instagram."); return; }
      setValidation(null); result.mutate(parsed.data);
    }}>
      <label htmlFor="direct-url" className="mb-2 block text-sm font-medium">Link do vídeo</label>
      <input id="direct-url" type="url" required maxLength={2000} className="sf-input" placeholder="Cole o link do YouTube, TikTok ou Instagram" value={url} disabled={result.isPending} onChange={(event) => { setUrl(event.target.value); reset(); }} />
      <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Link2 className="size-3.5 text-primary" />{platform ? `Link do ${platform} identificado` : "Links de vídeos públicos · Baixe apenas conteúdo autorizado"}</p>
      {preview.isPending && <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Carregando prévia do vídeo…</div>}
      {((card && !preview.isPending) || preparedFile) && <div className="sf-fade mt-6 overflow-hidden rounded-xl border border-border bg-card">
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
          <img src={card.thumbnail} alt={`Capa de ${card.title}`} referrerPolicy="no-referrer" className="aspect-video w-full object-cover" onError={() => setThumbFailed(true)} />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center bg-secondary"><Film className="size-8 text-primary" /></div>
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
            {card ? [card.platform, card.author].filter(Boolean).join(" · ") : platform || "Pronto para salvar"}
          </p>
        </div>
      </div>}
      <fieldset disabled={result.isPending} className="mt-7">
        <legend className="mb-3 text-sm font-medium">O que você quer baixar?</legend>
        <div className="grid grid-cols-2 gap-3">{(["video", "audio"] as const).map((value) => <Button type="button" key={value} aria-pressed={format === value} variant={format === value ? "secondary" : "outline"} className="h-20 flex-col border border-border text-sm active:scale-[0.97]" onClick={() => { setFormat(value); reset(); }}>{value === "video" ? <Film /> : <Music2 />}{value === "video" ? "Vídeo MP4" : "Áudio MP3"}</Button>)}</div>
      </fieldset>
      {!preparedFile && (
        <Button type="submit" disabled={result.isPending || !url.trim()} className="mt-5 h-12 w-full active:scale-[0.97]">{result.isPending ? <LoaderCircle className="animate-spin" /> : <ArrowDownToLine />}{result.isPending ? "Preparando arquivo…" : format === "video" ? "Preparar vídeo MP4" : "Preparar áudio MP3"}</Button>
      )}
    </form>
    {(validation || result.data?.error || result.isError) && <p role="alert" className="mt-5 border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">{validation || result.data?.error || "Não foi possível consultar o serviço. Tente novamente."}</p>}
    {preparedFile && <div className="sf-fade mt-6 border-y border-border py-5">
      <p className="break-words text-sm font-medium">{preparedFile.filename}</p>
      <Button asChild className="mt-4 h-11 w-full">
        <a
          href={preparedFile.url}
          download={preparedFile.filename}
          {...(preparedFile.url.startsWith("blob:") ? {} : { target: "_blank" })}
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          <ArrowDownToLine />Salvar arquivo
        </a>
      </Button>
      <p className="mt-3 text-xs text-muted-foreground">Se o arquivo abrir no celular, use Compartilhar → Salvar em Arquivos. O link é temporário.</p>
    </div>}
    <p className="mt-6 text-xs leading-relaxed text-muted-foreground">Teste de integração: os downloads dependem de um serviço autorizado configurado. Não acessamos contas privadas nem garantimos remoção de marcas d’água.</p>
  </section>;
}
