import { z } from "zod";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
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
  Youtube,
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
  validateSearch: z.object({
    area: z.string().optional(),
    url: z.string().optional(),
    format: z.enum(["video", "audio", "photo"]).optional(),
  }),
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
  const { area, url: initialUrl, format: initialFormat } = Route.useSearch();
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
    <main
      className={`sf-studio-bg flex min-h-screen flex-col font-sans text-foreground ${previewTrack ? "pb-36" : ""}`}
    >
      <header className="sf-fade sticky top-0 z-40 border-b border-[#243A5A]/85 bg-[#05070D]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <a
            href="/"
            aria-label="TrackFoundry — início"
            className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src="/trackfoundry-mark.svg"
              alt=""
              className="h-9 w-9 shrink-0 drop-shadow-[0_0_16px_rgba(96,165,250,0.24)]"
            />
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold leading-tight tracking-tight">
                Track<span className="text-[#93C5FD]">Foundry</span>
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">
                Prepare Your Sound.
              </span>
            </span>
          </a>

          <nav
            aria-label="Ferramentas"
            className="sf-pill-track order-3 grid w-full grid-cols-2 gap-1 rounded-xl p-1 md:order-2 md:flex md:w-auto"
          >
            <button
              type="button"
              aria-pressed={direct}
              onClick={() =>
                void navigate({ search: (previous) => ({ ...previous, area: "direct" }) })
              }
              className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring min-[400px]:text-xs sm:gap-2 sm:px-3.5 sm:text-sm ${
                direct
                  ? "border border-[#60A5FA]/60 bg-[#1E3A8A]/30 text-foreground shadow-[0_0_18px_rgba(59,130,246,0.16)]"
                  : "border border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Zap className={`size-3.5 shrink-0 ${direct ? "text-[#93C5FD]" : ""}`} />
              <span>Download direto</span>
            </button>
            <button
              type="button"
              aria-pressed={!direct}
              onClick={() =>
                void navigate({ search: (previous) => ({ ...previous, area: "repertoire" }) })
              }
              className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring min-[400px]:text-xs sm:gap-2 sm:px-3.5 sm:text-sm ${
                !direct
                  ? "border border-[#60A5FA]/60 bg-[#1E3A8A]/30 text-foreground shadow-[0_0_18px_rgba(59,130,246,0.16)]"
                  : "border border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <HardDrive className={`size-3.5 shrink-0 ${!direct ? "text-[#93C5FD]" : ""}`} />
              <span>Repertório e Pen Drive</span>
              {selected.length > 0 && (
                <span className="rounded-full bg-[#3B82F6]/30 px-1.5 py-0.5 font-mono text-[10px] tabular-nums leading-none text-[#93C5FD]">
                  {selected.length}
                </span>
              )}
            </button>
          </nav>

          <div className="order-2 hidden items-center gap-2 rounded-full border border-[#243A5A] bg-[#111D32]/90 px-3 py-1.5 text-xs text-muted-foreground sm:inline-flex md:order-3">
            <Disc3 className="h-3.5 w-3.5 text-[#93C5FD]" />
            <span className="font-mono text-[11px]">
              {direct ? "MP4, MP3 & Fotos" : "MP3 192 kbps"}
            </span>
            <span className="text-border">·</span>
            <span>{direct ? "10 redes" : "Pen Drive"}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-20 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <div hidden={!direct}>
          <DirectDownload initialUrl={initialUrl} initialFormat={initialFormat} />
        </div>
        <div hidden={direct}>
          <div className="sf-reveal mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Repertório e Pen Drive
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Monte seleções completas pelo YouTube ou com seus MP3s e grave tudo pronto para
                carro, som ou DJ.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="rounded-full border border-border/80 bg-card/80 px-3 py-1 font-mono">
                MP3 192 kbps
              </span>
              <span className="rounded-full border border-border/80 bg-card/80 px-3 py-1">
                Marca e capa em lote
              </span>
              <span className="rounded-full border border-border/80 bg-card/80 px-3 py-1">
                Ordem 01, 02, 03
              </span>
            </div>
          </div>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
            <section aria-label="Repertório" className="sf-panel min-w-0 rounded-2xl p-4 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-xl font-semibold">Monte sua lista</h2>
                  {selected.length > 0 && (
                    <span className="rounded-full border border-[#60A5FA]/40 bg-[#1E3A8A]/25 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[#93C5FD]">
                      {selected.length} na lista
                    </span>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-lg"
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
              <div className="sf-pill-track mb-4 grid grid-cols-2 gap-1 rounded-xl p-1 sm:inline-grid sm:w-auto">
                {(["search", "link"] as const).map((value) => {
                  const active = tab === value;
                  return (
                    <button
                      type="button"
                      key={value}
                      disabled={busy || searching}
                      aria-pressed={active}
                      onClick={() => {
                        setTab(value);
                        setSearchMessage(null);
                      }}
                      className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:gap-2 sm:px-3.5 sm:text-sm ${
                        active
                          ? "border border-[#60A5FA]/60 bg-[#1E3A8A]/28 text-foreground shadow-sm"
                          : "border border-transparent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {value === "search" ? (
                        <Search className={`size-3.5 ${active ? "text-[#93C5FD]" : ""}`} />
                      ) : (
                        <Link2 className={`size-3.5 ${active ? "text-[#93C5FD]" : ""}`} />
                      )}
                      <span>{value === "search" ? "Pesquisar músicas" : "Links do YouTube"}</span>
                    </button>
                  );
                })}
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
                  className="h-auto min-h-11 shrink-0 rounded-xl px-5 py-3 font-semibold"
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
                {tab === "search"
                  ? "Pesquise no YouTube e marque quantas músicas quiser · Conversão em MP3 192 kbps."
                  : "Cole vários links do YouTube (um por linha ou separados por espaço) para adicionar direto na fila."}
              </p>
              {searchMessage && (
                <p
                  role="status"
                  className="mt-4 break-words rounded-xl border border-[#60A5FA]/35 bg-[#1E3A8A]/18 px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                >
                  {searchMessage}
                </p>
              )}
              {searchMessage &&
                tab === "search" &&
                !tracks.length &&
                !searching &&
                query.trim() && (
                  <Button asChild variant="outline" size="sm" className="mt-3 rounded-lg">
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
                <div className="sf-well mt-4 max-h-36 overflow-y-auto rounded-xl p-3">
                  <h3 className="mb-1.5 text-xs font-semibold text-foreground">
                    Links indisponíveis · Tente novamente
                  </h3>
                  {failedLinks.map((link) => (
                    <p
                      key={link}
                      className="break-all py-0.5 font-mono text-xs text-muted-foreground"
                    >
                      {link}
                    </p>
                  ))}
                </div>
              )}
              {searching && !tracks.length && (
                <div
                  role="status"
                  className="sf-well mt-5 flex min-h-52 items-center justify-center gap-3 rounded-xl text-sm text-muted-foreground"
                >
                  <LoaderCircle className="h-5 w-5 animate-spin text-[#93C5FD]" />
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
                  className="mt-5 flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-[#243A5A] bg-[#0B1324]/55 px-6 py-10 text-center transition-colors hover:border-[#60A5FA]/55"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (!busy && !importing) void importAudio(event.dataTransfer.files);
                  }}
                >
                  <span className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-[#243A5A] bg-[#111D32] text-[#93C5FD]">
                    <Music2 className="h-6 w-6" strokeWidth={1.5} />
                  </span>
                  <h3 className="font-display text-base font-semibold">
                    {tab === "search"
                      ? "Busque músicas ou envie seus MP3s"
                      : "Importe vários links de uma vez"}
                  </h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {tab === "search"
                      ? "Pesquise acima para escolher faixas ou arraste arquivos MP3 do computador aqui."
                      : "Cole os links acima e clique em Importar links, ou arraste seus MP3s aqui."}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4 rounded-lg"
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
                  className="mt-4 rounded-xl"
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
                  className="mt-4 w-full rounded-xl xl:hidden"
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
              className="sf-panel-elevated min-w-0 rounded-2xl p-5 xl:sticky xl:top-24 xl:p-6"
            >
              <div className="mb-5 flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-semibold">Preparar e baixar</h2>
                <span className="rounded-md border border-border/80 bg-secondary/80 px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {selected.length} {selected.length === 1 ? "faixa" : "faixas"}
                </span>
              </div>
              <div className="mb-5 grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      value: "quick",
                      label: "Download Rápido",
                      sub: "Músicas originais",
                      Icon: Zap,
                    },
                    {
                      value: "custom",
                      label: "Modo Pen Drive",
                      sub: "Sua marca e capa",
                      Icon: HardDrive,
                    },
                  ] as const
                ).map(({ value, label, sub, Icon }) => {
                  const active = path === value;
                  return (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={active}
                      disabled={busy}
                      onClick={() => {
                        setPath(value);
                        setMessage(null);
                      }}
                      className={`flex min-h-22 cursor-pointer flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-all active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? "sf-card-selected"
                          : "border-[#243A5A]/75 bg-[#0B1324]/85 text-muted-foreground hover:border-[#60A5FA]/45 hover:bg-[#111D32] hover:text-foreground"
                      }`}
                    >
                      <span
                        className={`flex size-8 items-center justify-center rounded-lg border ${
                          active
                            ? "border-[#93C5FD]/45 bg-[#3B82F6]/25 text-[#93C5FD]"
                            : "border-[#243A5A]/80 bg-[#111D32] text-muted-foreground"
                        }`}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="mt-2.5 block">
                        <span className="block text-xs font-semibold leading-tight sm:text-sm">
                          {label}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {path === "custom" ? (
                <Personalization
                  settings={settings}
                  onChange={changeSettings}
                  logoUrl={logoUrl}
                  busy={busy}
                />
              ) : (
                <div className="sf-well mb-5 flex items-start gap-3 rounded-xl p-3.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#93C5FD]" />
                  <p>
                    Baixa suas faixas do jeito original, sem editar nome ou capa. Seus MP3s locais
                    ficam intactos e vídeos do YouTube viram MP3 com título e miniatura originais.
                  </p>
                </div>
              )}
              {path === "custom" && selected[0] && (
                <div className="sf-well my-5 rounded-xl p-3.5">
                  <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Prévia do nome · Faixa 01
                  </p>
                  <p className="break-words text-sm font-medium text-[#93C5FD]">
                    {outputName(selected[0], settings, 0)}
                  </p>
                  {selected.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="mt-2.5 text-left text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        aria-expanded={showAllNames}
                        onClick={() => setShowAllNames((open) => !open)}
                      >
                        + {selected.length - 1}{" "}
                        {selected.length - 1 === 1 ? "faixa seguirá" : "faixas seguirão"} este
                        padrão ·{" "}
                        <span className="font-medium text-[#93C5FD]">
                          {showAllNames ? "Ocultar lista" : "Ver lista completa"}
                        </span>
                      </button>
                      {showAllNames && (
                        <ol className="sf-reveal mt-3 max-h-56 space-y-1.5 overflow-y-auto border-t border-border/70 pt-2.5 font-mono text-[11px]">
                          {selected.map((track) => (
                            <li key={track.id} className="break-words text-muted-foreground">
                              {names.get(track.id)}
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  )}
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    {missingCover
                      ? "Envie uma capa para aplicar em todas as faixas."
                      : `Aplicado automaticamente a ${selected.length} faixa(s).`}
                  </p>
                </div>
              )}
              <fieldset disabled={busy} className="mt-5 space-y-2 border-t border-border/80 pt-5">
                <legend className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Exportação
                </legend>
                <button
                  type="button"
                  aria-pressed={exportMode === "zip"}
                  onClick={() => setExportMode("zip")}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                    exportMode === "zip"
                      ? "sf-card-selected"
                      : "border-[#243A5A]/75 bg-[#0B1324]/75 text-muted-foreground hover:border-[#60A5FA]/45 hover:bg-[#111D32] hover:text-foreground"
                  }`}
                >
                  <FolderArchive className="size-4 shrink-0 text-[#93C5FD]" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span>Baixar em ZIP</span>
                      <span className="rounded bg-[#3B82F6]/25 px-1.5 py-0.5 text-[10px] font-medium text-[#93C5FD]">
                        Recomendado
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Um único arquivo organizado para copiar ao Pen Drive
                    </span>
                  </span>
                  {exportMode === "zip" && <Check className="size-4 shrink-0 text-[#93C5FD]" />}
                </button>
                <button
                  type="button"
                  aria-pressed={exportMode === "individual"}
                  onClick={() => setExportMode("individual")}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                    exportMode === "individual"
                      ? "sf-card-selected"
                      : "border-[#243A5A]/75 bg-[#0B1324]/75 text-muted-foreground hover:border-[#60A5FA]/45 hover:bg-[#111D32] hover:text-foreground"
                  }`}
                >
                  <Download className="size-4 shrink-0 text-[#93C5FD]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">Baixar Faixas Individuais</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Salva uma música por vez no navegador
                    </span>
                  </span>
                  {exportMode === "individual" && (
                    <Check className="size-4 shrink-0 text-[#93C5FD]" />
                  )}
                </button>
              </fieldset>
              {shouldSuggestZip(mobile, selected.length) && (
                <p
                  role="status"
                  className="mt-4 rounded-xl border border-[#60A5FA]/35 bg-[#1E3A8A]/18 px-3.5 py-2.5 text-xs leading-relaxed text-foreground"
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
              <div className="mt-5 flex items-center justify-between border-t border-border/80 pt-4 font-mono text-xs text-muted-foreground">
                <span className="tabular-nums">{selected.length} faixa(s)</span>
                <span>
                  {selected.some((track) => track.youtubeId) ? "MP3 · 192 kbps" : "MP3 · Original"}
                </span>
              </div>
              <Button
                className="sf-btn-electric mt-4 h-auto min-h-12 w-full whitespace-normal rounded-xl px-4 py-3 font-semibold text-white"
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
                {busy
                  ? "Baixando…"
                  : path === "quick"
                    ? "Download Rápido"
                    : "Baixar Personalizadas"}
                {!busy && selected.length > 0 && (
                  <span className="font-mono tabular-nums">({selected.length})</span>
                )}
              </Button>
              {progress && (
                <div role="status" className="sf-well mt-4 rounded-xl p-3.5">
                  <p className="font-mono text-xs font-medium text-foreground">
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
                  className="mt-3 w-full rounded-xl"
                  onClick={() => downloadController.current?.abort()}
                >
                  <X />
                  Cancelar fila
                </Button>
              )}
              {message && (
                <p
                  role="status"
                  className="mt-4 break-words rounded-xl border border-border/80 bg-muted/40 px-3.5 py-2.5 text-sm leading-relaxed text-muted-foreground"
                >
                  {message}
                </p>
              )}
            </aside>
          </div>
        </div>
      </div>

      <footer className="border-t border-[#243A5A]/70 bg-[#05070D]/90">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <span>
            TrackFoundry <span className="mx-2 text-[#93C5FD]">/</span> Prepare Your Sound.
          </span>
          <span className="font-mono text-[11px]">A Source Foundry Product</span>
        </div>
      </footer>
      {previewTrack && (
        <PreviewPlayer
          key={previewTrack.id}
          track={previewTrack}
          onClose={() => setPreviewTrack(null)}
        />
      )}
    </main>
  );
}
