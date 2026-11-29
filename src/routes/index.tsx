import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  Link2,
  Search,
  Upload,
  Music2,
  ImagePlus,
  LoaderCircle,
  X,
  Type,
} from "lucide-react";
import { buildFileName, prepareMp3, type ApplyMode } from "@/lib/tagger";
import { searchMusic, type MusicTrack } from "@/lib/music-search";
import { Button } from "@/components/ui/button";
import { MusicResults } from "@/components/music-results";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BeatGrab — Busque músicas e baixe MP3 com sua marca" },
      {
        name: "description",
        content:
          "Pesquise músicas no Internet Archive, selecione uma ou várias e baixe MP3 com prefixo, capa personalizada ou ambos.",
      },
      { property: "og:title", content: "BeatGrab — Busca de músicas e MP3 personalizados" },
      {
        property: "og:description",
        content:
          "Selecione músicas e aplique nome, capa ou ambos em downloads individuais ou em lote.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const MODES = [
  { value: "prefix", label: "Só nome / prefixo", Icon: Type },
  { value: "cover", label: "Só foto / capa", Icon: ImagePlus },
  { value: "both", label: "Nome e foto", Icon: Music2 },
] as const;

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function Index() {
  const [tab, setTab] = useState<"link" | "search">("search");
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [prefix, setPrefix] = useState("Prévia");
  const [album, setAlbum] = useState("");
  const [mode, setMode] = useState<ApplyMode>("both");
  const [logo, setLogo] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [selected, setSelected] = useState<MusicTrack[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const searchedQuery = useRef("");
  const controller = useRef<AbortController | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const applyName = mode !== "cover";
  const applyCover = mode !== "prefix";

  useEffect(() => {
    if (!logo) {
      setLogoUrl(null);
      return;
    }
    const url = URL.createObjectURL(logo);
    setLogoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);
  useEffect(
    () => () => {
      controller.current?.abort();
      downloadController.current?.abort();
    },
    [],
  );

  const onAudio = (audio: File | undefined) => {
    if (!audio) return;
    if (!/\.mp3$/i.test(audio.name)) {
      setMsg("Envie um arquivo MP3.");
      return;
    }
    setFile(audio);
    setSelected([]);
    setTitle(audio.name.replace(/\.[^.]+$/, ""));
    setMsg(null);
  };
  const onLogo = (image: File | undefined) => {
    if (!image) return;
    if (!["image/png", "image/jpeg"].includes(image.type)) {
      setMsg("Use uma capa PNG ou JPG.");
      return;
    }
    setLogo(image);
    setMsg(null);
  };

  const search = async (more = false) => {
    if (tab === "link") {
      setSearchMsg(
        "Links do YouTube ainda precisam de um serviço de conversão. Use a pesquisa do Internet Archive ou envie um MP3.",
      );
      return;
    }
    const term = more ? searchedQuery.current : query.trim();
    if (!term) {
      setSearchMsg("Digite o nome da música ou do artista.");
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const nextPage = more ? page + 1 : 1;
    setSearching(true);
    setSearchMsg(null);
    if (!more) {
      setTracks([]);
      setHasMore(false);
      searchedQuery.current = term;
    }
    try {
      const result = await searchMusic(term, nextPage, abort.signal);
      setTracks((previous) => {
        const combined = more ? [...previous, ...result.tracks] : result.tracks;
        return [...new Map(combined.map((track) => [track.id, track])).values()];
      });
      setPage(nextPage);
      setHasMore(result.hasMore);
      if (result.partial)
        setSearchMsg("Alguns resultados não carregaram. Você pode baixar os disponíveis.");
      else if (!result.tracks.length)
        setSearchMsg(
          result.hasMore
            ? "Nenhum MP3 nesta página. Carregue mais resultados."
            : "Nenhuma música encontrada. Tente outro nome ou artista.",
        );
    } catch (error) {
      if (!abort.signal.aborted)
        setSearchMsg(
          error instanceof Error ? error.message : "Não foi possível buscar. Tente novamente.",
        );
    } finally {
      if (!abort.signal.aborted) setSearching(false);
    }
  };

  const toggle = (track: MusicTrack) => {
    setSelected((previous) =>
      previous.some((item) => item.id === track.id)
        ? previous.filter((item) => item.id !== track.id)
        : [...previous, track],
    );
    setFile(null);
    setMsg(null);
  };
  const selectAll = () => {
    setSelected((previous) =>
      tracks.every((track) => previous.some((item) => item.id === track.id))
        ? previous.filter((item) => !tracks.some((track) => track.id === item.id))
        : [...new Map([...previous, ...tracks].map((track) => [track.id, track])).values()],
    );
    setFile(null);
  };

  const download = async () => {
    if (!file && !selected.length) {
      setMsg("Selecione uma música ou envie um MP3 primeiro.");
      return;
    }
    if (applyCover && !logo) {
      setMsg("Envie uma foto/capa ou escolha Só nome / prefixo.");
      return;
    }
    const abort = new AbortController();
    downloadController.current = abort;
    setBusy(true);
    setMsg(null);
    const failed: string[] = [];
    let completed = 0;
    try {
      const cover = logo ? await logo.arrayBuffer() : undefined;
      const sources = file
        ? [{ title, artist, album, fileName: file.name, file }]
        : selected.map((track) => ({ ...track, file: null }));
      const entries: Record<string, Uint8Array> = {};
      for (const [index, source] of sources.entries()) {
        if (abort.signal.aborted) break;
        setMsg(`Preparando ${index + 1} de ${sources.length}: ${source.title}`);
        try {
          let audio: ArrayBuffer;
          if (source.file) audio = await source.file.arrayBuffer();
          else {
            if (!("url" in source)) throw new Error("Áudio indisponível.");
            const response = await fetch(source.url, { signal: abort.signal });
            if (!response.ok) throw new Error("Áudio indisponível.");
            audio = await response.arrayBuffer();
          }
          if (abort.signal.aborted) break;
          const result = await prepareMp3(audio, {
            mode,
            prefix,
            title: source.title,
            artist: source.artist,
            album: source.album,
            originalName: source.fileName,
            cover,
          });
          if (abort.signal.aborted) break;
          if (sources.length === 1) save(result.blob, result.name);
          else {
            let name = result.name;
            let duplicate = 2;
            while (entries[name]) {
              name = result.name.replace(/\.mp3$/i, ` (${duplicate++}).mp3`);
            }
            entries[name] = new Uint8Array(await result.blob.arrayBuffer());
          }
          completed++;
        } catch (error) {
          if (abort.signal.aborted) break;
          failed.push(source.title);
          if (sources.length === 1) throw error;
        }
      }
      if (completed && sources.length > 1) {
        const { zip } = await import("fflate");
        const bytes = await new Promise<Uint8Array>((resolve, reject) =>
          zip(entries, { level: 0 }, (error, data) => (error ? reject(error) : resolve(data))),
        );
        save(
          new Blob([new Uint8Array(bytes).buffer], { type: "application/zip" }),
          "BeatGrab - músicas.zip",
        );
      }
      setMsg(
        `${completed} música(s) baixada(s).${abort.signal.aborted ? " Restante cancelado." : ""}${failed.length ? ` Não foi possível baixar: ${failed.join(", ")}. Tente novamente.` : ""}`,
      );
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Não foi possível baixar. Tente novamente.");
    } finally {
      setBusy(false);
      downloadController.current = null;
    }
  };

  const input =
    "w-full rounded-xl border border-input bg-background/60 px-4 py-3 outline-hidden focus:ring-2 focus:ring-ring disabled:opacity-50";
  const preview = selected[0];
  const finalName = applyName
    ? buildFileName(prefix, file ? title : preview?.title || title, "")
    : file?.name || preview?.fileName || "Nome original.mp3";

  return (
    <main className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <header className="mb-10 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Music2 className="h-5 w-5" />
          </div>
          <span className="font-display text-xl font-extrabold">BeatGrab</span>
        </header>
        <section className="mb-8 text-center">
          <h1 className="font-display text-4xl font-extrabold leading-tight md:text-6xl">
            Seu MP3, <span className="text-primary">com a sua marca.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
            Uma música ou a seleção inteira. Do seu jeito.
          </p>
        </section>
        <div className="rounded-3xl border border-border bg-card p-5 md:p-8">
          <div className="mb-4 inline-flex rounded-xl bg-muted p-1">
            {(["search", "link"] as const).map((value) => (
              <Button
                key={value}
                variant={tab === value ? "default" : "ghost"}
                disabled={busy || searching}
                onClick={() => {
                  setTab(value);
                  setSearchMsg(null);
                }}
                aria-pressed={tab === value}
              >
                {value === "link" ? <Link2 /> : <Search />}
                {value === "link" ? "Colar link" : "Pesquisar"}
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
            <input
              aria-label="Link ou pesquisa"
              className={input}
              value={query}
              disabled={busy}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                tab === "link" ? "https://youtube.com/watch?v=..." : "Nome da música ou artista"
              }
            />
            <Button
              type="submit"
              size="lg"
              disabled={searching || busy}
              className="h-auto shrink-0 bg-accent py-3 text-accent-foreground"
            >
              {searching ? <LoaderCircle className="animate-spin" /> : <Search />}Buscar
            </Button>
          </form>
          {tab === "search" && (
            <p className="mt-2 text-xs text-muted-foreground">
              Internet Archive · MP3 na qualidade original · Respeite os direitos de cada obra.
            </p>
          )}
          {searchMsg && (
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {searchMsg}
            </p>
          )}
          {!!tracks.length && (
            <fieldset disabled={busy} className="min-w-0">
              <MusicResults
                tracks={tracks}
                selected={selected}
                onToggle={toggle}
                onSelectAll={selectAll}
                hasMore={hasMore}
                loading={searching}
                onMore={() => void search(true)}
              />
            </fieldset>
          )}
          {!tracks.length && hasMore && (
            <Button
              className="mt-3"
              variant="outline"
              disabled={searching || busy}
              onClick={() => void search(true)}
            >
              Carregar mais
            </Button>
          )}
          {!!selected.length && (
            <div className="mt-4 flex items-center justify-between gap-3 text-sm">
              <span>{selected.length} música(s) selecionada(s)</span>
              <Button variant="ghost" disabled={busy} onClick={() => setSelected([])}>
                <X />
                Limpar seleção
              </Button>
            </div>
          )}
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => audioInput.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!busy) onAudio(event.dataTransfer.files[0]);
            }}
            className="mt-5 flex h-auto w-full flex-col gap-2 whitespace-normal rounded-2xl border-2 border-dashed border-border p-8 text-muted-foreground"
          >
            <Upload />
            {file ? (
              <span className="max-w-full break-all text-foreground">{file.name}</span>
            ) : (
              <span>Ou arraste / clique para enviar um MP3</span>
            )}
          </Button>
          <input
            ref={audioInput}
            aria-label="Enviar MP3"
            type="file"
            accept="audio/mpeg,.mp3"
            hidden
            onChange={(event) => {
              onAudio(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <fieldset disabled={busy} className="mt-6 min-w-0">
            <legend className="mb-2 text-sm font-semibold">Modo de aplicação</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {MODES.map(({ value, label, Icon }) => (
                <Button
                  key={value}
                  variant={mode === value ? "default" : "outline"}
                  className="h-auto min-h-11 whitespace-normal"
                  aria-pressed={mode === value}
                  onClick={() => {
                    setMode(value);
                    setMsg(null);
                  }}
                >
                  <Icon />
                  {label}
                </Button>
              ))}
            </div>
          </fieldset>
          <fieldset disabled={busy} className="mt-6 grid min-w-0 gap-6 md:grid-cols-[1fr_220px]">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="min-w-0 text-sm">
                Título
                <input
                  className={`${input} mt-1`}
                  disabled={!applyName || !!selected.length}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={selected.length ? "Título de cada música" : "Título da música"}
                />
              </label>
              <label className="min-w-0 text-sm">
                Artista
                <input
                  className={`${input} mt-1`}
                  disabled={!applyName || !!selected.length}
                  value={artist}
                  onChange={(event) => setArtist(event.target.value)}
                  placeholder={selected.length ? "Artista de cada música" : "Artista"}
                />
              </label>
              <label className="min-w-0 text-sm">
                Prefixo do arquivo
                <input
                  className={`${input} mt-1`}
                  disabled={!applyName}
                  value={prefix}
                  onChange={(event) => setPrefix(event.target.value)}
                  placeholder="Prévia, DJ Fulano, CD Verão..."
                />
              </label>
              <label className="min-w-0 text-sm">
                Álbum / CD
                <input
                  className={`${input} mt-1`}
                  disabled={!applyName || !!selected.length}
                  value={album}
                  onChange={(event) => setAlbum(event.target.value)}
                  placeholder="Álbum original"
                />
              </label>
              <div className="text-sm text-muted-foreground sm:col-span-2">
                Formato: MP3 · Qualidade original do arquivo
              </div>
            </div>
            <label
              className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-border bg-muted text-sm text-muted-foreground ${!applyCover ? "opacity-40" : ""}`}
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Capa personalizada"
                  className="h-full w-full object-cover"
                />
              ) : (
                <>
                  <ImagePlus className="h-6 w-6" />
                  Foto / capa
                </>
              )}
              <input
                aria-label="Enviar capa"
                type="file"
                accept="image/png,image/jpeg"
                disabled={!applyCover}
                hidden
                onChange={(event) => {
                  onLogo(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          </fieldset>
          <div className="mt-6 break-words rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
            Nome final: <span className="font-semibold text-foreground">{finalName}</span>
            {selected.length > 1 && (
              <span className="mt-1 block">{selected.length} arquivos MP3 em um ZIP</span>
            )}
          </div>
          <Button
            onClick={() => void download()}
            disabled={busy || searching}
            className="mt-5 h-auto w-full whitespace-normal py-4 font-display font-semibold"
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
            {selected.length > 1 ? `Baixar ${selected.length} músicas (ZIP)` : "Baixar MP3"}
          </Button>
          {busy && (
            <Button
              variant="outline"
              className="mt-3 w-full"
              onClick={() => downloadController.current?.abort()}
            >
              <X />
              Cancelar
            </Button>
          )}
          {msg && (
            <p role="status" className="mt-4 break-words text-center text-sm text-muted-foreground">
              {msg}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
