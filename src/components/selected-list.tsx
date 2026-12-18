import { ListMusic, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";
import { formatDuration } from "@/lib/invidious";

export function SelectedList({
  tracks,
  names,
  busy,
  onRemove,
  onClear,
  onPreview,
}: {
  tracks: MusicTrack[];
  names: Map<string, string>;
  busy: boolean;
  onRemove: (track: MusicTrack) => void;
  onClear: () => void;
  onPreview: (track: MusicTrack) => void;
}) {
  return (
    <section aria-label="Minha lista" className="mt-7 border-t border-border/80 pt-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="font-display text-xl font-semibold">Minha lista</h2>
          <span className="rounded-full border border-border/80 bg-secondary/80 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {tracks.length}
          </span>
        </div>
        {tracks.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 rounded-lg text-xs text-muted-foreground hover:text-foreground"
            disabled={busy}
            onClick={onClear}
          >
            <X className="size-3.5" />
            Limpar lista
          </Button>
        )}
      </div>
      {!tracks.length ? (
        <div className="sf-well flex items-center gap-3 rounded-xl px-4 py-4 text-sm text-muted-foreground">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#243A5A] bg-[#111D32] text-[#93C5FD]">
            <ListMusic className="h-4 w-4" />
          </span>
          <p className="text-xs leading-relaxed sm:text-sm">
            Sua fila está vazia. Marque músicas da busca, importe links do YouTube ou envie MP3s do
            computador.
          </p>
        </div>
      ) : (
        <ol className="sf-well max-h-[420px] divide-y divide-border/60 overflow-y-auto rounded-xl px-3 py-1">
          {tracks.map((track, index) => (
            <li
              key={track.id}
              className="sf-row grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-secondary/70 font-mono text-[11px] tabular-nums text-muted-foreground">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{track.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/80">
                    {track.youtubeId ? "YouTube" : track.file ? "MP3 enviado" : "Catálogo"}
                  </span>
                  {track.artist && ` · ${track.artist}`}
                  {track.duration !== undefined && (
                    <span className="font-mono tabular-nums">
                      {" "}
                      · {formatDuration(track.duration)}
                    </span>
                  )}
                </p>
                {names.has(track.id) && (
                  <p className="mt-1 truncate font-mono text-[11px] text-[#93C5FD]">
                    {names.get(track.id)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-lg"
                  aria-label={`Ouvir prévia de ${track.title}`}
                  title="Ouvir prévia"
                  onClick={() => onPreview(track)}
                >
                  <Play className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                  disabled={busy}
                  aria-label={`Remover ${track.title} da lista`}
                  onClick={() => onRemove(track)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
