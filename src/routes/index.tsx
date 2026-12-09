import { z } from "zod";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Youtube,
  ArrowDownToLine,
  Check,
  Disc3,
  Download,
  FolderArchive,
  HardDrive,
  Link2,
  LoaderCircle,
  Music2,
  Search,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MusicResults } from "@/components/music-results";
import { Personalization } from "@/components/personalization";
import { SelectedList } from "@/components/selected-list";
import { PreviewPlayer } from "@/components/preview-player";
import { DirectDownload } from "@/components/direct-download";
import { getYoutubeProvider } from "@/lib/music-catalog";
import type { MusicTrack } from "@/lib/music-search";
import {
  exportTracks,
  outputName,
  shouldSuggestZip,
  type Customization,
  type ExportMode,
} from "@/lib/downloads";
import { parseYoutubeLinks } from "@/lib/youtube-links";

export const Route = createFileRoute("/")({
  validateSearch: z.object({ area: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "TrackFoundry — Prepare Your Sound." },
      {
        name: "description",
        content:
          "TrackFoundry, a Source Foundry product. Prepare downloads de áudio e vídeo de links sociais ou organize seu Pen Drive com prefixo, capa e numeração em lote.",
      },
      { property: "og:title", content: "TrackFoundry — Prepare Your Sound." },
      {
        property: "og:description",
        content:
          "Seu repertório, pronto para tocar. Downloads em MP3, personalização em lote e exportação em ZIP ou faixas individuais.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { area } = Route.useSearch();
  const navigate = Route.useNavigate();
  const direct = area !== "repertoire";
  const [tab, setTab] = useState<"search" | "link">("search");
  const [query, setQuery] = useState("");
  const [linksText, setLinksText] = useState("");
  const [failedLinks, setFailedLinks] = useState<string[]>([]);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [selected, setSelected] = useState<MusicTrack[]>([]);
  const [previewTrack, setPreviewTrack] = useState<MusicTrack | null>(null);
  const [path, setPath] = useState<"quick" | "custom">("quick");
  const [exportMode, setExportMode] = useState<ExportMode>("zip");
  const [settings, setSettings] = useState<Customization>({
    mode: "both",
    prefix: "",
    numbered: false,
  });
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [mobile, setMobile] = useState(false);
  const [showAllNames, setShowAllNames] = useState(false);
  const searchedQuery = useRef("");
  const controller = useRef<AbortController | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const localUrls = useRef<string[]>([]);
  const lock = useRef(false);
  const sidebar = useRef<HTMLElement>(null);
  const provider = getYoutubeProvider();

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!settings.cover) {
      setLogoUrl(null);
      return;
    }
    const url = URL.createObjectURL(settings.cover);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [settings.cover]);
  useEffect(
    () => () => {
      controller.current?.abort();
      downloadController.current?.abort();
      localUrls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  const search = async (more = false) => {
    if (tab === "link") {
      const parsed = parseYoutubeLinks(linksText);
      setFailedLinks([]);
      if (!parsed.links.length) {
        setSearchMessage("Cole pelo menos um link válido de vídeo do YouTube.");
        return;
      }
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      setSearching(true);
      setSearchMessage(null);
      try {
        const result = await provider.importLinks(parsed.links, abort.signal);
        const imported = result.tracks;
        if (abort.signal.aborted) return;
        setSelected((previous) => [
          ...new Map([...previous, ...imported].map((track) => [track.id, track])).values(),
        ]);
        setSearchMessage(
          `${imported.length} faixa(s) importada(s).${result.failed.length ? ` ${result.failed.length} link(s) indisponível(is).` : ""}${parsed.invalid.length ? ` ${parsed.invalid.length} entrada(s) inválida(s) ignorada(s).` : ""}`,
        );
        setFailedLinks(result.failed);
      } catch (error) {
        if (!abort.signal.aborted) {
          setFailedLinks(parsed.links);
          setSearchMessage(
            error instanceof Error ? error.message : "Não foi possível importar os links.",
          );
        }
      } finally {
        if (!abort.signal.aborted) setSearching(false);
      }
      return;
    }
    const term = more ? searchedQuery.current : query.trim();
    if (!term) {
      setSearchMessage("Digite o nome da música ou do artista.");
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const nextPage = more ? page + 1 : 1;
    setSearching(true);
    setSearchMessage(null);
    if (!more) {
      setTracks([]);
      setHasMore(false);
      searchedQuery.current = term;
    }
    try {
      const result = await provider.search(term, nextPage, abort.signal);
      if (abort.signal.aborted) return;
      setTracks((previous) => [
        ...new Map(
          (more ? [...previous, ...result.tracks] : result.tracks).map((track) => [
            track.id,
            track,
          ]),
        ).values(),
      ]);
      setPage(nextPage);
      setHasMore(result.hasMore);
      if (result.partial)
        setSearchMessage("Algumas faixas não carregaram. As demais estão disponíveis.");
      else if (!result.tracks.length)
        setSearchMessage(
          result.hasMore
            ? "Nenhum vídeo disponível nesta página. Carregue mais resultados."
            : "Nenhuma faixa encontrada. Tente outro nome ou artista.",
        );
    } catch (error) {
      if (!abort.signal.aborted)
        setSearchMessage(
          error instanceof Error ? error.message : "Não foi possível buscar. Tente novamente.",
        );
    } finally {
      if (!abort.signal.aborted) setSearching(false);
    }
  };

  const importAudio = async (files: FileList | null) => {
    if (!files || lock.current) return;
    const incomingFiles = Array.from(files);
    setImporting(true);
    const imported: MusicTrack[] = [];
    const failed: string[] = [];
    try {
      const { parseBuffer } = await import("music-metadata");
      for (const file of incomingFiles) {
        try {
          if (!/\.mp3$/i.test(file.name)) throw new Error("MP3 obrigatório");
          const metadata = await parseBuffer(new Uint8Array(await file.arrayBuffer()), {
            mimeType: "audio/mpeg",
          });
          if (metadata.format.container !== "MPEG" || !metadata.format.codec?.includes("Layer 3"))
            throw new Error("MP3 inválido");
          const url = URL.createObjectURL(file);
          localUrls.current.push(url);
          const picture = metadata.common.picture?.[0];
          let imageUrl = "";
          if (picture) {
            imageUrl = URL.createObjectURL(
              new Blob([new Uint8Array(picture.data).buffer], { type: picture.format }),
            );
            localUrls.current.push(imageUrl);
          }
          imported.push({
            id: `local:${crypto.randomUUID()}`,
            title: metadata.common.title || file.name.replace(/\.mp3$/i, ""),
            artist: metadata.common.artist || "",
            album: metadata.common.album || "",
            fileName: file.name,
            file,
            url,
            sourceUrl: "",
            imageUrl,
            ...(metadata.format.duration === undefined
              ? {}
              : { duration: metadata.format.duration }),
          });
        } catch {
          failed.push(file.name);
        }
      }
      setSelected((previous) => [...previous, ...imported]);
      setMessage(
        `${imported.length} MP3(s) adicionado(s).${failed.length ? ` Arquivos inválidos: ${failed.join(", ")}.` : ""}`,
      );
    } catch {
      setMessage("Não foi possível ler os arquivos. Tente novamente.");
    } finally {
      setImporting(false);
    }
  };

  const toggle = (track: MusicTrack) => {
    setSelected((previous) =>
      previous.some((item) => item.id === track.id)
        ? previous.filter((item) => item.id !== track.id)
        : [...previous, track],
    );
    setMessage(null);
  };
  const selectAll = () =>
    setSelected((previous) =>
      tracks.every((track) => previous.some((item) => item.id === track.id))
        ? previous.filter((item) => !tracks.some((track) => track.id === item.id))
        : [...new Map([...previous, ...tracks].map((track) => [track.id, track])).values()],
    );

  const changeSettings = (next: Customization) => {
    if (next.cover && !["image/png", "image/jpeg"].includes(next.cover.type)) {
      setMessage("Use uma capa PNG ou JPG.");
      return;
    }
    setSettings(next);
    setMessage(null);
  };
  // Pen Drive settings apply live to every selected track; no separate "apply" step.
  const missingCover = settings.mode !== "prefix" && !settings.cover;
  const names = new Map<string, string>();
  if (path === "custom")
    selected.forEach((track, index) => names.set(track.id, outputName(track, settings, index)));

  const download = async (single?: MusicTrack) => {
    if (lock.current) return;
    const sources = single ? [single] : selected;
    if (!sources.length) {
      setMessage("Selecione pelo menos uma faixa.");
      return;
    }
    const customized = !single && path === "custom";
    if (customized && missingCover) {
      setMessage("Escolha uma capa ou selecione Só nome.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage(null);
    const abort = new AbortController();
    downloadController.current = abort;
    try {
      const result = await exportTracks({
        tracks: sources,
        mode: single ? "individual" : exportMode,
        signal: abort.signal,
        ...(customized ? { settings: { ...settings } } : {}),
        onProgress: (current, total, title) => setProgress({ current, total, title }),
      });
      setMessage(
        `${result.completed} download(s) enviado(s) ao navegador.${result.failed.length ? ` Falharam: ${result.failed.join(", ")}. Tente essas faixas novamente.` : ""}`,
      );
    } catch (error) {
      setMessage(
        abort.signal.aborted
          ? "Fila cancelada. Downloads já enviados ao navegador não são interrompidos."
          : error instanceof Error
            ? error.message
            : "Não foi possível baixar. Tente novamente.",
      );
    } finally {
      setBusy(false);
      lock.current = false;
      downloadController.current = null;
      setProgress(null);
    }
  };

  return (
    <main className={`min-h-screen bg-background font-sans text-foreground ${previewTrack ? "pb-28" : ""}`}>
      <header className="sf-fade border-b border-border/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 md:px-10">
          <a
            href="/"
            aria-label="TrackFoundry — início"
            className="flex min-w-0 items-center gap-3 rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img src="/trackfoundry-mark.svg" alt="" className="h-9 w-9 shrink-0" />
            <span className="font-display text-xl font-semibold">
              TrackFoundry
              <span className="mt-0.5 block font-sans text-[10px] font-normal text-muted-foreground">
                A Source Foundry Product
              </span>
            </span>
          </a>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Disc3 className="h-4 w-4 text-primary" />
            <span className="hidden sm:inline">MP3</span> Estúdio digital
          </span>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 pb-20 pt-10 md:px-10 md:pt-16">
        <div className="sf-reveal mb-12 flex flex-wrap items-end justify-between gap-6 md:mb-16">
          <div className="min-w-0">
            <h1 className="font-display text-[34px] font-bold leading-[1.12] min-[375px]:text-[40px] sm:text-6xl md:text-7xl">
              TrackFoundry
            </h1>
            <p className="mt-3 font-display text-xl font-medium text-primary md:text-2xl">
              Prepare Your Sound.
            </p>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
              Áudio e vídeo direto ao ponto. Seu repertório, do seu jeito.
            </p>
          </div>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Youtube className="h-4 w-4 text-primary" />
            YouTube · TikTok · Instagram
          </span>
        </div>
        <nav aria-label="Ferramentas" className="mb-8 grid grid-cols-2 gap-2 border-b border-border pb-4 sm:flex">
          <Button variant={direct ? "secondary" : "ghost"} aria-pressed={direct} className="h-auto min-h-11 whitespace-normal" onClick={() => void navigate({ search: (previous) => ({ ...previous, area: "direct" }) })}><Zap />Download direto</Button>
          <Button variant={!direct ? "secondary" : "ghost"} aria-pressed={!direct} className="h-auto min-h-11 whitespace-normal" onClick={() => void navigate({ search: (previous) => ({ ...previous, area: "repertoire" }) })}><HardDrive />Repertório e Pen Drive</Button>
        </nav>
        <div hidden={!direct}><DirectDownload /></div>
        <div hidden={direct}>
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
          <section aria-label="Repertório" className="min-w-0">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold">Repertório</h2>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || importing}
                onClick={() => audioInput.current?.click()}
              >
                <Upload />
                {importing ? "Lendo MP3s…" : "Enviar MP3s"}
              </Button>
            </div>
            <input
              ref={audioInput}
              aria-label="Enviar MP3"
              type="file"
              accept="audio/mpeg,.mp3"
              multiple
              hidden
              onChange={(event) => {
                void importAudio(event.target.files);
                event.target.value = "";
              }}
            />
            <div className="mb-4 grid grid-cols-2 gap-1 border-b border-border pb-2 sm:flex">
              {(["search", "link"] as const).map((value) => (
                <Button
                  key={value}
                  className="h-auto min-h-10 min-w-0 whitespace-normal px-2 text-xs min-[375px]:text-sm sm:px-4"
                  variant={tab === value ? "secondary" : "ghost"}
                  disabled={busy || searching}
                  aria-pressed={tab === value}
                  onClick={() => {
                    setTab(value);
                    setSearchMessage(null);
                  }}
                >
                  {value === "search" ? <Search /> : <Link2 />}
                  {value === "search" ? "Pesquisar músicas" : "Links do YouTube"}
                </Button>
              ))}
            </div>
            <form
              className="flex flex-col gap-3 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault();
                void search();
              }}
            >
              {tab === "search" ? (
                <input
                  aria-label="Pesquisar no YouTube"
                  className="sf-input"
                  value={query}
                  disabled={busy || searching}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Música, artista ou lançamento no YouTube"
                />
              ) : (
                <textarea
                  aria-label="Links do YouTube"
                  className="sf-input min-h-28 resize-y"
                  value={linksText}
                  disabled={busy || searching}
                  onChange={(event) => setLinksText(event.target.value)}
                  placeholder={"https://youtube.com/watch?v=...\nhttps://youtu.be/..."}
                />
              )}
              <Button
                type="submit"
                className="h-auto min-h-12 shrink-0 px-5 py-3"
                disabled={searching || busy || importing}
              >
                {searching ? (
                  <LoaderCircle className="animate-spin" />
                ) : tab === "search" ? (
                  <Search />
                ) : (
                  <Link2 />
                )}
                {tab === "search" ? "Buscar" : "Importar links"}
              </Button>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Baixe apenas conteúdo autorizado · YouTube → MP3 192 kbps · Sem aumento da qualidade
              da fonte.
            </p>
            {searchMessage && (
              <p
                role="status"
                className="mt-4 break-words border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground"
              >
                {searchMessage}
              </p>
            )}
            {searchMessage && tab === "search" && !tracks.length && !searching && query.trim() && (
              <Button asChild variant="outline" size="sm" className="mt-3">
                <a
                  href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Youtube /> Abrir busca no YouTube
                </a>
              </Button>
            )}
            {tab === "link" && failedLinks.length > 0 && (
              <div className="mt-4 max-h-36 overflow-y-auto border-y border-border py-3">
                <h3 className="mb-2 text-xs font-medium">Links indisponíveis · Tente novamente</h3>
                {failedLinks.map((link) => (
                  <p key={link} className="break-all py-1 text-xs text-muted-foreground">
                    {link}
                  </p>
                ))}
              </div>
            )}
            {searching && !tracks.length && (
              <div
                role="status"
                className="flex min-h-56 items-center justify-center gap-3 text-sm text-muted-foreground"
              >
                <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
                Buscando faixas…
              </div>
            )}
            {!!tracks.length && (
              <MusicResults
                tracks={tracks}
                onPreview={setPreviewTrack}
                selected={selected}
                onToggle={toggle}
                onSelectAll={selectAll}
                hasMore={hasMore}
                loading={searching}
                onMore={() => void search(true)}
                onQuickDownload={(track) => void download(track)}
                busy={busy || importing}
                names={names}
                coverUrl={path === "custom" && settings.mode !== "prefix" ? logoUrl : null}
              />
            )}
            {!tracks.length && !searching && (
              <div
                className="flex min-h-64 flex-col items-center justify-center border-b border-border text-center"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!busy && !importing) void importAudio(event.dataTransfer.files);
                }}
              >
                <Music2 className="mb-4 h-10 w-10 text-primary/60" strokeWidth={1} />
                <h3 className="text-base font-medium">Seu próximo repertório começa aqui.</h3>
                <p className="mt-2 text-sm text-muted-foreground">Nenhuma faixa na lista.</p>
                <Button
                  variant="ghost"
                  className="mt-4"
                  disabled={busy || importing}
                  onClick={() => audioInput.current?.click()}
                >
                  <Upload />
                  Adicionar arquivos MP3
                </Button>
              </div>
            )}
            {!tracks.length && hasMore && (
              <Button
                className="mt-4"
                variant="outline"
                disabled={busy || searching}
                onClick={() => void search(true)}
              >
                Carregar mais
              </Button>
            )}
            <SelectedList
              onPreview={setPreviewTrack}
              tracks={selected}
              names={names}
              busy={busy}
              onRemove={toggle}
              onClear={() => setSelected([])}
            />
            {selected.length > 0 && (
              <Button
                variant="outline"
                className="mt-4 w-full lg:hidden"
                onClick={() =>
                  sidebar.current?.scrollIntoView({
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "instant"
                      : "smooth",
                    block: "start",
                  })
                }
              >
                <ArrowDownToLine />
                Exportar {selected.length} faixa(s)
              </Button>
            )}
          </section>
          <aside
            ref={sidebar}
            aria-label="Preparar e baixar"
            className="min-w-0 border-t border-border pt-6 lg:sticky lg:top-8 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
          >
            <h2 className="mb-6 font-display text-2xl font-semibold">Preparar e baixar</h2>
            <div className="mb-6 grid grid-cols-2 gap-2">
              <Button
                variant={path === "quick" ? "default" : "outline"}
                aria-pressed={path === "quick"}
                disabled={busy}
                onClick={() => {
                  setPath("quick");
                  setMessage(null);
                }}
                className="h-auto min-h-24 flex-col gap-2 whitespace-normal p-3 transition-transform hover:-translate-y-0.5"
              >
                <Zap />
                <span>Download Rápido</span>
                <span className="text-[11px] font-normal">Sem personalização</span>
              </Button>
              <Button
                variant={path === "custom" ? "default" : "outline"}
                aria-pressed={path === "custom"}
                disabled={busy}
                onClick={() => {
                  setPath("custom");
                  setMessage(null);
                }}
                className="h-auto min-h-24 flex-col gap-2 whitespace-normal p-3 transition-transform hover:-translate-y-0.5"
              >
                <HardDrive />
                <span>Modo Pen Drive</span>
                <span className="text-[11px] font-normal">Personalizado</span>
              </Button>
            </div>
            {path === "custom" ? (
              <Personalization
                settings={settings}
                onChange={changeSettings}
                logoUrl={logoUrl}
                busy={busy}
              />
            ) : (
              <div className="mb-6 flex items-start gap-3 text-sm text-muted-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p>
                  MP3s enviados permanecem intactos. No YouTube, o áudio é convertido para MP3 com
                  título e canal originais; a miniatura vira capa quando disponível.
                </p>
              </div>
            )}
            {path === "custom" && selected[0] && (
              <div className="my-5 border-y border-border py-4">
                <p className="mb-2 text-xs text-muted-foreground">Prévia do nome · Faixa 01</p>
                <p className="break-words text-sm font-medium text-primary">
                  {outputName(selected[0], settings, 0)}
                </p>
                {selected.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="mt-3 text-left text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      aria-expanded={showAllNames}
                      onClick={() => setShowAllNames((open) => !open)}
                    >
                      + {selected.length - 1} {selected.length - 1 === 1 ? "faixa seguirá" : "faixas seguirão"} este padrão ·{" "}
                      <span className="text-primary">{showAllNames ? "Ocultar lista" : "Ver lista completa"}</span>
                    </button>
                    {showAllNames && (
                      <ol className="sf-reveal mt-3 max-h-60 space-y-1.5 overflow-y-auto text-xs">
                        {selected.map((track) => (
                          <li key={track.id} className="break-words text-muted-foreground">
                            {names.get(track.id)}
                          </li>
                        ))}
                      </ol>
                    )}
                  </>
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  {missingCover
                    ? "Envie uma capa para aplicar em todas as faixas."
                    : `Aplicado automaticamente a ${selected.length} faixa(s).`}
                </p>
              </div>
            )}
            <fieldset disabled={busy} className="mt-6 space-y-2 border-t border-border pt-5">
              <legend className="mb-3 font-display text-lg font-semibold">Exportação</legend>
              <Button
                variant={exportMode === "zip" ? "secondary" : "outline"}
                aria-pressed={exportMode === "zip"}
                className="h-auto w-full justify-start whitespace-normal px-3 py-3 text-left"
                onClick={() => setExportMode("zip")}
              >
                <FolderArchive className="text-primary" />
                <span>
                  Baixar em ZIP
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    Recomendado para PC e Pen Drive
                  </span>
                </span>
                {exportMode === "zip" && <Check className="ml-auto" />}
              </Button>
              <Button
                variant={exportMode === "individual" ? "secondary" : "outline"}
                aria-pressed={exportMode === "individual"}
                className="h-auto w-full justify-start whitespace-normal px-3 py-3 text-left"
                onClick={() => setExportMode("individual")}
              >
                <Download className="text-primary" />
                <span>
                  Baixar Faixas Individuais
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    Fila sequencial
                  </span>
                </span>
                {exportMode === "individual" && <Check className="ml-auto" />}
              </Button>
            </fieldset>
            {shouldSuggestZip(mobile, selected.length) && (
              <p
                role="status"
                className="mt-4 border-l-2 border-primary pl-3 text-xs leading-relaxed text-muted-foreground"
              >
                Mais de 15 músicas no celular: recomendamos ZIP para evitar travamentos e muitos
                downloads separados.
              </p>
            )}
            {exportMode === "individual" && selected.length > 1 && (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Seu navegador pode pedir permissão para vários downloads. Se bloquear a fila,
                escolha ZIP.
              </p>
            )}
            <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
              <span>{selected.length} faixa(s)</span>
              <span>
                {selected.some((track) => track.youtubeId) ? "MP3 · 192 kbps" : "MP3 · Original"}
              </span>
            </div>
            <Button
              className="mt-4 h-auto min-h-12 w-full whitespace-normal px-3 py-3"
              disabled={
                busy ||
                searching ||
                importing ||
                !selected.length ||
                (path === "custom" && missingCover)
              }
              onClick={() => void download()}
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
              {busy ? "Baixando…" : path === "quick" ? "Download Rápido" : "Baixar Personalizadas"}
              {!busy && selected.length > 0 && <span>({selected.length})</span>}
            </Button>
            {progress && (
              <div role="status" className="mt-4">
                <p className="text-sm font-medium">
                  Baixando {progress.current} de {progress.total}…
                </p>
                <progress
                  aria-label="Progresso do lote"
                  max={progress.total}
                  value={progress.current}
                  className="sf-progress mt-2 h-1.5 w-full"
                />
                <p className="mt-2 break-words text-xs text-muted-foreground">{progress.title}</p>
              </div>
            )}
            {busy && (
              <Button
                variant="outline"
                className="mt-3 w-full"
                onClick={() => downloadController.current?.abort()}
              >
                <X />
                Cancelar fila
              </Button>
            )}
            {message && (
              <p
                role="status"
                className="mt-4 break-words text-sm leading-relaxed text-muted-foreground"
              >
                {message}
              </p>
            )}
          </aside>
        </div>
        </div>
      </div>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground md:px-10">
          <span>
            TrackFoundry <span className="mx-2 text-primary">/</span> Prepare Your Sound.
          </span>
          <span>A Source Foundry Product</span>
        </div>
      </footer>
      {previewTrack && <PreviewPlayer key={previewTrack.id} track={previewTrack} onClose={() => setPreviewTrack(null)} />}
    </main>
  );
}
