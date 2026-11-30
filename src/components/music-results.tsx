import { useRef, useState } from "react";
import { Download, ExternalLink, LoaderCircle, Music2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { MusicTrack } from "@/lib/music-search";

export function MusicResults({
  tracks,
  selected,
  onToggle,
  onSelectAll,
  hasMore,
  loading,
  onMore,
  onQuickDownload,
  busy,
  names,
  coverUrl,
}: {
  tracks: MusicTrack[];
  selected: MusicTrack[];
  onToggle: (track: MusicTrack) => void;
  onSelectAll: () => void;
  hasMore: boolean;
  loading: boolean;
  onMore: () => void;
  onQuickDownload: (track: MusicTrack) => void;
  busy: boolean;
  names: Map<string, string>;
  coverUrl: string | null;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const formatTime = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  return (
    <section aria-label="Resultados da busca" className="mt-6 border-t border-border py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {tracks.length} faixas{" "}
          <span className="font-normal text-muted-foreground">
            · {selected.length} selecionadas
          </span>
        </h2>
        <Button variant="ghost" size="sm" onClick={onSelectAll} disabled={loading || busy}>
          {tracks.every((track) => selected.some((item) => item.id === track.id))
            ? "Desmarcar resultados"
            : "Selecionar resultados"}
        </Button>
      </div>
      <div className="max-h-[640px] overflow-y-auto pr-1">
        {tracks.map((track) => (
          <article
            key={track.id}
            className={`group flex items-start gap-3 border-b border-border py-4 transition-colors last:border-0 ${selected.some((item) => item.id === track.id) ? "bg-primary/5" : "hover:bg-muted/40"}`}
          >
            <Checkbox
              className="mt-5"
              aria-label={`Selecionar ${track.title}`}
              checked={selected.some((item) => item.id === track.id)}
              disabled={busy}
              onCheckedChange={() => onToggle(track)}
            />
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
              <Music2 className="absolute inset-4 h-6 w-6 text-muted-foreground" />
              {((names.has(track.id) && coverUrl) || track.imageUrl) && (
                <img
                  src={names.has(track.id) && coverUrl ? coverUrl : track.imageUrl}
                  alt=""
                  loading="lazy"
                  className="relative h-full w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-sm font-semibold">{track.title}</h3>
              <p className="break-words text-xs text-muted-foreground">
                {track.artist || track.album || "Arquivo local"}
                {track.duration !== undefined && <span> · {formatTime(track.duration)}</span>}
              </p>
              {names.has(track.id) && (
                <p className="mt-1 break-words text-xs text-primary">{names.get(track.id)}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  aria-label={`Ouvir prévia de ${track.title}`}
                  onClick={() => {
                    setAudioError(null);
                    if (playing === track.id) {
                      audio.current?.pause();
                      setPlaying(null);
                    } else setPlaying(track.id);
                  }}
                >
                  {playing === track.id ? <Pause /> : <Play />}
                  {playing === track.id ? "Pausar" : "Prévia"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={busy}
                  aria-label={`Download rápido de ${track.title}`}
                  onClick={() => onQuickDownload(track)}
                >
                  <Download />
                  Baixar
                </Button>
              </div>
              {playing === track.id && (
                <audio
                  ref={audio}
                  aria-label={`Ouvir ${track.title}`}
                  controls
                  autoPlay
                  src={track.url}
                  onEnded={() => setPlaying(null)}
                  onError={() => setAudioError(track.id)}
                  className="mt-2 h-8 w-full max-w-sm"
                />
              )}
              {audioError === track.id && (
                <p role="status" className="mt-2 text-xs text-destructive">
                  Prévia indisponível. Tente novamente ou abra a fonte.
                </p>
              )}
            </div>
            {track.sourceUrl && (
              <Button asChild variant="ghost" size="icon">
                <a
                  href={track.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Fonte de ${track.title}`}
                  title="Ver fonte"
                >
                  <ExternalLink />
                </a>
              </Button>
            )}
          </article>
        ))}
      </div>
      {hasMore && (
        <Button
          variant="outline"
          className="mt-3 w-full"
          disabled={loading || busy}
          onClick={onMore}
        >
          {loading && <LoaderCircle className="animate-spin" />}Carregar mais
        </Button>
      )}
    </section>
  );
}
