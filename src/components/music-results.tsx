import { Download, ExternalLink, LoaderCircle, Music2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { MusicTrack } from "@/lib/music-search";
import { formatDuration } from "@/lib/invidious";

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
  onPreview,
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
  onPreview: (track: MusicTrack) => void;
}) {
  const allSelected = tracks.every((track) => selected.some((item) => item.id === track.id));

  return (
    <section aria-label="Resultados da busca" className="mt-6 border-t border-border/80 pt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="font-display text-base font-semibold">{tracks.length} faixas</h2>
          <span className="rounded-full border border-border/80 bg-secondary/70 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {selected.length} selecionadas
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 rounded-lg text-xs"
          onClick={onSelectAll}
          disabled={loading || busy}
        >
          {allSelected ? "Desmarcar resultados" : "Selecionar resultados"}
        </Button>
      </div>
      <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
        {tracks.map((track, index) => {
          const isSelected = selected.some((item) => item.id === track.id);
          return (
            <article
              key={track.id}
              style={{ animationDelay: `${Math.min(index % 20, 10) * 30}ms` }}
              className={`sf-row group flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                isSelected
                  ? "border-[#60A5FA]/55 bg-[#1E3A8A]/20"
                  : "border-transparent bg-[#0B1324]/55 hover:border-[#243A5A] hover:bg-[#111D32]"
              }`}
            >
              <Checkbox
                className="mt-4"
                aria-label={`Selecionar ${track.title}`}
                checked={isSelected}
                disabled={busy}
                onCheckedChange={() => onToggle(track)}
              />
              <div
                className={`relative h-14 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-secondary/70 ${
                  track.youtubeId ? "w-20 sm:w-24" : "w-14"
                }`}
              >
                <Music2 className="absolute inset-0 m-auto h-5 w-5 text-muted-foreground" />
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
                <h3 className="break-words text-sm font-semibold leading-snug">{track.title}</h3>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">
                  {track.artist || track.album || "Arquivo local"}
                  {track.duration !== undefined && (
                    <span className="font-mono tabular-nums">
                      {" "}
                      · {formatDuration(track.duration)}
                    </span>
                  )}
                </p>
                {names.has(track.id) && (
                  <p className="mt-1.5 inline-block max-w-full truncate rounded-md border border-[#60A5FA]/35 bg-[#1E3A8A]/20 px-2 py-0.5 font-mono text-[11px] text-[#93C5FD]">
                    {names.get(track.id)}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-7 rounded-lg px-2.5 text-xs"
                    aria-label={`Ouvir prévia de ${track.title}`}
                    onClick={() => onPreview(track)}
                  >
                    <Play className="size-3" /> Prévia
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground"
                    disabled={busy}
                    aria-label={`Download rápido de ${track.title}`}
                    onClick={() => onQuickDownload(track)}
                  >
                    <Download className="size-3" />
                    Baixar
                  </Button>
                </div>
              </div>
              {track.sourceUrl && (
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <a
                    href={track.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Fonte de ${track.title}`}
                    title="Ver fonte"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </Button>
              )}
            </article>
          );
        })}
      </div>
      {hasMore && (
        <Button
          variant="outline"
          className="mt-3 h-10 w-full rounded-xl"
          disabled={loading || busy}
          onClick={onMore}
        >
          {loading && <LoaderCircle className="animate-spin" />}Carregar mais
        </Button>
      )}
    </section>
  );
}
