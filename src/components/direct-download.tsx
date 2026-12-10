import { useEffect, useState } from "react";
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

function triggerAnchorDownload(href: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = "noopener noreferrer";
  anchor.referrerPolicy = "no-referrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function triggerDirectFileDownload(file: { url: string; filename: string }) {
  if (isTunnelMediaUrl(file.url) || file.url.startsWith("blob:")) {
    triggerAnchorDownload(file.url, file.filename);
    return;
  }
  try {
    const response = await fetch(file.url, { referrerPolicy: "no-referrer" });
    if (!response.ok) return;
    const blobUrl = URL.createObjectURL(await response.blob());
    triggerAnchorDownload(blobUrl, file.filename);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
  } catch {
    // Keep the result card visible so the user can save manually without opening a secondary tab unexpectedly.
  }
}

export function DirectDownload() {
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DirectMediaInput["format"]>("video");
  const [validation, setValidation] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const resolve = useServerFn(resolveDirectMediaFn);
  const result = useMutation({
    mutationFn: async (data: DirectMediaInput): Promise<DirectMediaResult> => {
      try {
        const file = await requestClientDirectMedia({
          url: data.url,
          mode: data.format,
        });
        return { file, error: null };
      } catch {
        return resolve({ data });
      }
    },
    onSuccess: (resolved) => {
      if (resolved.file) {
        void triggerDirectFileDownload(resolved.file);
      }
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
  const reset = () => { result.reset(); setValidation(null); };
  return <section aria-label="Download direto" className="mx-auto max-w-2xl py-6 sm:py-10">
    <h2 className="font-display text-3xl font-semibold sm:text-4xl">Cole o link. Escolha o arquivo.</h2>
    <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">YouTube, TikTok e Instagram em uma área só. Sem lista, prefixo ou capa. O seu Pen Drive fica separado.</p>
    <form className="mt-8" onSubmit={(event) => {
      event.preventDefault();
      if (result.isPending) return;
      const parsed = directMediaSchema.safeParse({ url, format });
      if (!parsed.success) { setValidation("Cole um link de vídeo válido do YouTube, TikTok ou Instagram."); return; }
      setValidation(null); result.mutate(parsed.data);
    }}>
      <label htmlFor="direct-url" className="mb-2 block text-sm font-medium">Link do vídeo</label>
      <input id="direct-url" type="url" required maxLength={2000} className="sf-input" placeholder="Cole o link do YouTube, TikTok ou Instagram" value={url} disabled={result.isPending} onChange={(event) => { setUrl(event.target.value); reset(); }} />
      <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Link2 className="size-3.5 text-primary" />{platform ? `Link do ${platform} identificado` : "Links de vídeos públicos · Baixe apenas conteúdo autorizado"}</p>
      {preview.isPending && <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Carregando prévia do vídeo…</div>}
      {card && !preview.isPending && <div className="sf-fade mt-6 overflow-hidden rounded-xl border border-border bg-card">
        {card.thumbnail && !thumbFailed ? <img src={card.thumbnail} alt={`Capa de ${card.title}`} referrerPolicy="no-referrer" className="aspect-video w-full object-cover" onError={() => setThumbFailed(true)} /> : <div className="flex aspect-video w-full items-center justify-center bg-secondary"><Film className="size-8 text-primary" /></div>}
        <div className="p-4"><p className="line-clamp-2 text-sm font-semibold">{card.title}</p><p className="mt-1 truncate text-xs text-muted-foreground">{[card.platform, card.author].filter(Boolean).join(" · ")}</p></div>
      </div>}
      <fieldset disabled={result.isPending} className="mt-7">
        <legend className="mb-3 text-sm font-medium">O que você quer baixar?</legend>
        <div className="grid grid-cols-2 gap-3">{(["video", "audio"] as const).map((value) => <Button type="button" key={value} aria-pressed={format === value} variant={format === value ? "secondary" : "outline"} className="h-20 flex-col border border-border text-sm active:scale-[0.97]" onClick={() => { setFormat(value); reset(); }}>{value === "video" ? <Film /> : <Music2 />}{value === "video" ? "Vídeo MP4" : "Áudio MP3"}</Button>)}</div>
      </fieldset>
      <Button type="submit" disabled={result.isPending || !url.trim()} className="mt-5 h-12 w-full active:scale-[0.97]">{result.isPending ? <LoaderCircle className="animate-spin" /> : <ArrowDownToLine />}{result.isPending ? "Preparando arquivo…" : format === "video" ? "Preparar vídeo MP4" : "Preparar áudio MP3"}</Button>
    </form>
    {(validation || result.data?.error || result.isError) && <p role="alert" className="mt-5 border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">{validation || result.data?.error || "Não foi possível consultar o serviço. Tente novamente."}</p>}
    {result.data?.file && <div className="sf-fade mt-6 border-y border-border py-5">
      <p className="break-words text-sm font-medium">{result.data.file.filename}</p>
      {/\.mp3$/i.test(result.data.file.filename) ? (
        <audio controls preload="none" src={result.data.file.url} className="mt-3 w-full" />
      ) : (
        <video controls playsInline preload="none" poster={card?.thumbnail && !thumbFailed ? card.thumbnail : undefined} src={result.data.file.url} className="mt-3 max-h-96 w-full rounded-lg bg-black" />
      )}
      <Button asChild className="mt-4 h-11 w-full">
        <a
          href={result.data.file.url}
          download={result.data.file.filename}
          {...(isTunnelMediaUrl(result.data.file.url) ? {} : { target: "_blank" })}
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
