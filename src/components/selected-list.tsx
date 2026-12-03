import { ListMusic, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";
import { formatDuration } from "@/lib/invidious";

export function SelectedList({
  tracks,
  names,
  busy,
  onRemove,
  onClear,
}: {
  tracks: MusicTrack[];
  names: Map<string, string>;
  busy: boolean;
  onRemove: (track: MusicTrack) => void;
  onClear: () => void;
}) {
  return (
    <section aria-label="Minha lista" className="sf-reveal mt-12 rounded-xl border border-border bg-card/60 p-5 md:p-7">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Escolhidas</p>
          <h2 className="font-display text-3xl font-medium">Minha lista</h2>
        </div>
        {tracks.length > 0 && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onClear}>
            <X />
            Limpar lista
          </Button>
        )}
      </div>
      {!tracks.length ? (
        <p className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
          <ListMusic className="h-5 w-5 text-primary" />
          Marque músicas da busca, importe links ou envie MP3s: tudo fica guardado aqui.
        </p>
      ) : (
        <ol className="max-h-[420px] overflow-y-auto pr-1">
          {tracks.map((track, index) => (
            <li
              key={track.id}
              className="sf-row grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border py-3 last:border-0"
              style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}
            >
              <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{track.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {track.youtubeId ? "YouTube" : track.file ? "MP3 enviado" : "Catálogo"}
                  {track.artist && ` · ${track.artist}`}
                  {track.duration !== undefined && ` · ${formatDuration(track.duration)}`}
                </p>
                {names.has(track.id) && (
                  <p className="truncate text-xs text-primary">{names.get(track.id)}</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`Remover ${track.title} da lista`}
                onClick={() => onRemove(track)}
              >
                <X />
              </Button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
