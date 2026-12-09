import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, Film, Link2, LoaderCircle, Music2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { directMediaSchema, socialPlatform, type DirectMediaInput } from "@/lib/direct-media";
import { resolveDirectMediaFn } from "@/lib/direct-media.functions";

export function DirectDownload() {
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DirectMediaInput["format"]>("video");
  const [validation, setValidation] = useState<string | null>(null);
  const resolve = useServerFn(resolveDirectMediaFn);
  const result = useMutation({ mutationFn: (data: DirectMediaInput) => resolve({ data }) });
  const platform = socialPlatform(url.trim());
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
      <fieldset disabled={result.isPending} className="mt-7">
        <legend className="mb-3 text-sm font-medium">O que você quer baixar?</legend>
        <div className="grid grid-cols-2 gap-3">{(["video", "audio"] as const).map((value) => <Button type="button" key={value} aria-pressed={format === value} variant={format === value ? "secondary" : "outline"} className="h-20 flex-col border border-border text-sm active:scale-[0.97]" onClick={() => { setFormat(value); reset(); }}>{value === "video" ? <Film /> : <Music2 />}{value === "video" ? "Vídeo MP4" : "Áudio MP3"}</Button>)}</div>
      </fieldset>
      <Button type="submit" disabled={result.isPending || !url.trim()} className="mt-5 h-12 w-full active:scale-[0.97]">{result.isPending ? <LoaderCircle className="animate-spin" /> : <ArrowDownToLine />}{result.isPending ? "Preparando arquivo…" : format === "video" ? "Preparar vídeo MP4" : "Preparar áudio MP3"}</Button>
    </form>
    {(validation || result.data?.error || result.isError) && <p role="alert" className="mt-5 border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">{validation || result.data?.error || "Não foi possível consultar o serviço. Tente novamente."}</p>}
    {result.data?.file && <div className="sf-fade mt-6 border-y border-border py-5"><p className="break-words text-sm font-medium">{result.data.file.filename}</p><Button asChild className="mt-4 h-11 w-full"><a href={result.data.file.url} rel="noopener noreferrer" referrerPolicy="no-referrer"><ArrowDownToLine />Salvar arquivo</a></Button><p className="mt-3 text-xs text-muted-foreground">Se o arquivo abrir no celular, use Compartilhar → Salvar em Arquivos. O link é temporário.</p></div>}
    <p className="mt-6 text-xs leading-relaxed text-muted-foreground">Teste de integração: os downloads dependem de um serviço autorizado configurado. Não acessamos contas privadas nem garantimos remoção de marcas d’água.</p>
  </section>;
}
