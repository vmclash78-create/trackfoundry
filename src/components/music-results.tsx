import { ExternalLink, LoaderCircle, Music2 } from "lucide-react";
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
}: {
  tracks: MusicTrack[];
  selected: MusicTrack[];
  onToggle: (track: MusicTrack) => void;
  onSelectAll: () => void;
  hasMore: boolean;
  loading: boolean;
  onMore: () => void;
}) {
  return (
    <section aria-label="Resultados da busca" className="mt-5 border-y border-border py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {tracks.length} músicas · {selected.length} selecionadas
        </h2>
        <Button variant="outline" onClick={onSelectAll} disabled={loading}>
          {tracks.every((track) => selected.some((item) => item.id === track.id))
            ? "Desmarcar resultados"
            : "Selecionar resultados"}
        </Button>
      </div>
      <div className="max-h-[420px] overflow-y-auto">
        {tracks.map((track) => (
          <article
            key={track.id}
            className="flex items-start gap-3 border-b border-border py-4 last:border-0"
          >
            <Checkbox
              className="mt-5"
              aria-label={`Selecionar ${track.title}`}
              checked={selected.some((item) => item.id === track.id)}
              onCheckedChange={() => onToggle(track)}
            />
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
              <Music2 className="absolute inset-4 h-6 w-6 text-muted-foreground" />
              <img
                src={track.imageUrl}
                alt=""
                loading="lazy"
                className="relative h-full w-full object-cover"
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-sm font-semibold">{track.title}</h3>
              <p className="break-words text-xs text-muted-foreground">
                {track.artist || track.album}
              </p>
              <audio
                aria-label={`Ouvir ${track.title}`}
                controls
                preload="none"
                src={track.url}
                className="mt-2 h-8 w-full max-w-sm"
              />
            </div>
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
          </article>
        ))}
      </div>
      {hasMore && (
        <Button variant="outline" className="mt-3 w-full" disabled={loading} onClick={onMore}>
          {loading && <LoaderCircle className="animate-spin" />}Carregar mais
        </Button>
      )}
    </section>
  );
}
