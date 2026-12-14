import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";

export function PreviewPlayer({ track, onClose }: { track: MusicTrack; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<"loading" | "playing" | "paused" | "blocked" | "error">(
    "loading",
  );
  const [expanded, setExpanded] = useState(Boolean(track.youtubeId));
  const [origin, setOrigin] = useState("");

  const command = (func: string) =>
    frame.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args: [] }),
      "https://www.youtube.com",
    );

  useEffect(() => {
    setOrigin(window.location.origin);
    if (!track.youtubeId) {
      void audio.current?.play().catch(() => setStatus("blocked"));
      return;
    }
    const listen = (event: MessageEvent) => {
      if (
        event.origin !== "https://www.youtube.com" ||
        event.source !== frame.current?.contentWindow
      )
        return;
      try {
        const message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (message.event === "onReady") {
          command("playVideo");
        }
        if (message.event === "onAutoplayBlocked") setStatus("blocked");
        if (message.event === "onError") setStatus("error");
        const state = message.event === "onStateChange" ? message.info : message.info?.playerState;
        if (state === 1) setStatus("playing");
        if (state === 2 || state === 0 || state === 5) setStatus("paused");
        if (state === 3) setStatus("loading");
      } catch {
        /* Ignore unrelated player messages. */
      }
    };
    window.addEventListener("message", listen);
    // Official embeds may never emit readiness when restricted; leave a usable play action.
    const timer = window.setTimeout(
      () => setStatus((current) => (current === "loading" ? "blocked" : current)),
      8000,
    );
    return () => {
      window.removeEventListener("message", listen);
      window.clearTimeout(timer);
    };
  }, [track.youtubeId]);

  const toggle = () => {
    if (track.youtubeId) command(status === "playing" ? "pauseVideo" : "playVideo");
    else if (status === "playing") audio.current?.pause();
    else void audio.current?.play().catch(() => setStatus("blocked"));
  };

  const statusText =
    status === "loading"
      ? "Abrindo prévia…"
      : status === "playing"
        ? track.artist || "Tocando agora"
        : status === "error"
          ? "Prévia indisponível"
          : status === "blocked"
            ? "Toque no vídeo para iniciar"
            : "Prévia pausada";

  const actionControls = (
    <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
      <Button
        variant="default"
        size="icon"
        className="size-8 shrink-0 rounded-full shadow-[0_0_20px_oklch(0.785_0.142_202_/_0.3)] active:scale-[0.97] sm:size-9"
        disabled={status === "error"}
        aria-label={status === "playing" ? "Pausar prévia" : "Reproduzir prévia"}
        onClick={toggle}
      >
        {status === "loading" ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : status === "playing" ? (
          <Pause className="size-4" />
        ) : (
          <Play className="size-4" />
        )}
      </Button>
      {track.youtubeId && !expanded && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 rounded-lg"
          aria-label="Expandir vídeo"
          title="Expandir vídeo"
          onClick={() => setExpanded(true)}
        >
          <ChevronUp className="size-4" />
        </Button>
      )}
      {track.sourceUrl && (
        <Button asChild variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg">
          <a
            href={track.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir prévia no YouTube"
            title="Abrir no YouTube"
          >
            <ExternalLink className="size-4" />
          </a>
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 rounded-lg"
        aria-label="Fechar prévia"
        onClick={onClose}
      >
        <X className="size-4" />
      </Button>
    </div>
  );

  return (
    <section
      aria-label="Player de prévia"
      className="sf-fade fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)_+_12px)] z-40 mx-auto max-w-2xl rounded-2xl border border-primary/35 bg-card/95 shadow-[0_24px_64px_oklch(0_0_0_/_0.6)] backdrop-blur-xl"
    >
      {track.youtubeId ? (
        <div
          className={expanded ? "flex flex-col" : "flex items-center gap-3 p-2.5 sm:gap-4 sm:p-3"}
        >
          {expanded ? (
            <div
              key="yt-header"
              className="flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2.5"
            >
              <p className="text-xs text-muted-foreground">
                Recolha o vídeo para continuar ouvindo enquanto navega.
              </p>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-lg"
                aria-label="Recolher vídeo"
                title="Recolher vídeo (continua tocando)"
                onClick={() => setExpanded(false)}
              >
                <ChevronDown className="size-4" />
              </Button>
            </div>
          ) : null}

          <div
            key="yt-video-slot"
            className={expanded ? "px-3.5 pt-3.5" : "w-[152px] shrink-0 sm:w-[200px]"}
          >
            <div
              className={
                expanded
                  ? "mx-auto aspect-video w-full max-w-[380px] overflow-hidden rounded-xl border border-border/70 bg-black"
                  : "aspect-video w-full overflow-hidden rounded-lg border border-border/70 bg-black"
              }
            >
              {origin && (
                <iframe
                  ref={frame}
                  title={`Prévia de ${track.title}`}
                  width="380"
                  height="214"
                  className="h-full w-full border-0"
                  src={`https://www.youtube.com/embed/${encodeURIComponent(track.youtubeId)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(origin)}`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  onLoad={() => {
                    frame.current?.contentWindow?.postMessage(
                      JSON.stringify({ event: "listening", id: "trackfoundry" }),
                      "https://www.youtube.com",
                    );
                    for (const event of [
                      "onReady",
                      "onStateChange",
                      "onError",
                      "onAutoplayBlocked",
                    ])
                      frame.current?.contentWindow?.postMessage(
                        JSON.stringify({
                          event: "command",
                          func: "addEventListener",
                          args: [event],
                        }),
                        "https://www.youtube.com",
                      );
                    command("playVideo");
                  }}
                />
              )}
            </div>
          </div>

          <div
            key="yt-controls"
            className={
              expanded
                ? "mt-3 flex h-16 items-center gap-2.5 border-t border-border/80 px-3.5 sm:gap-3 sm:px-4"
                : "flex min-w-0 flex-1 flex-col justify-between gap-2 sm:flex-row sm:items-center sm:gap-3"
            }
          >
            {expanded ? (
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                {track.imageUrl ? (
                  <img
                    src={track.imageUrl}
                    alt=""
                    width="44"
                    height="44"
                    className="size-11 shrink-0 rounded-lg border border-border/70 object-cover"
                  />
                ) : (
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-secondary">
                    <Music2 className="size-5 text-primary" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{track.title}</p>
                  <p role="status" className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {statusText}
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-snug">{track.title}</p>
                <p role="status" className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {statusText}
                </p>
              </div>
            )}
            {actionControls}
          </div>
        </div>
      ) : (
        <>
          <audio
            ref={audio}
            autoPlay
            src={track.url}
            onPlaying={() => setStatus("playing")}
            onPause={() => setStatus("paused")}
            onEnded={() => setStatus("paused")}
            onError={() => setStatus("error")}
          />
          <div className="flex h-16 items-center gap-2.5 px-3 sm:gap-3 sm:px-4">
            {track.imageUrl ? (
              <img
                src={track.imageUrl}
                alt=""
                width="44"
                height="44"
                className="size-11 shrink-0 rounded-lg border border-border/70 object-cover"
              />
            ) : (
              <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-secondary">
                <Music2 className="size-5 text-primary" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{track.title}</p>
              <p role="status" className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {statusText}
              </p>
            </div>
            {actionControls}
          </div>
        </>
      )}
    </section>
  );
}
