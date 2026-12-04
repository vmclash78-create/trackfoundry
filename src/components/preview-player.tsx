import { useEffect, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, Pause, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";

export function PreviewPlayer({ track, onClose }: { track: MusicTrack; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<"loading" | "playing" | "paused" | "blocked" | "error">("loading");
  const [origin, setOrigin] = useState("");
  const command = (func: string) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "https://www.youtube.com");
  useEffect(() => {
    setOrigin(window.location.origin);
    if (!track.youtubeId) {
      void audio.current?.play().catch(() => setStatus("blocked"));
      return;
    }
    const listen = (event: MessageEvent) => {
      if (event.origin !== "https://www.youtube.com" || event.source !== frame.current?.contentWindow) return;
      try {
        const message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (message.event === "onReady") { command("playVideo"); }
        if (message.event === "onAutoplayBlocked") setStatus("blocked");
        if (message.event === "onError") setStatus("error");
        const state = message.event === "onStateChange" ? message.info : message.info?.playerState;
        if (state === 1) setStatus("playing");
        if (state === 2 || state === 0 || state === 5) setStatus("paused");
        if (state === 3) setStatus("loading");
      } catch { /* Ignore unrelated player messages. */ }
    };
    window.addEventListener("message", listen);
    // Official embeds may never emit readiness when restricted; leave a usable play action.
    const timer = window.setTimeout(() => setStatus((current) => current === "loading" ? "blocked" : current), 8000);
    return () => { window.removeEventListener("message", listen); window.clearTimeout(timer); };
  }, [track.youtubeId]);
  const toggle = () => {
    if (track.youtubeId) command(status === "playing" ? "pauseVideo" : "playVideo");
    else if (status === "playing") audio.current?.pause();
    else void audio.current?.play().catch(() => setStatus("blocked"));
  };
  return <section aria-label="Player de prévia" className="sf-fade fixed inset-x-0 bottom-0 z-40 border-t border-primary/40 bg-card pb-[env(safe-area-inset-bottom)]">
    <div className="mx-auto max-w-7xl px-4 py-3 md:px-10">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-xs font-medium text-primary">Prévia · {track.title}</p>
        <Button variant="ghost" size="icon" aria-label="Fechar prévia" title="Fechar prévia" onClick={onClose} className="h-8 w-8 shrink-0"><X /></Button>
      </div>
      <div className={track.youtubeId ? "grid grid-cols-[200px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[320px_minmax(0,1fr)] sm:gap-6" : "flex flex-wrap items-center gap-3"}>
        {track.youtubeId ? (origin && <iframe ref={frame} title={`Prévia de ${track.title}`} width="320" height="200" className="h-[200px] w-full rounded-md border-0" src={`https://www.youtube.com/embed/${encodeURIComponent(track.youtubeId)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(origin)}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen onLoad={() => {
          frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "trackfoundry" }), "https://www.youtube.com");
          for (const event of ["onReady", "onStateChange", "onError", "onAutoplayBlocked"]) frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: [event] }), "https://www.youtube.com");
          command("playVideo");
        }} />) : <audio ref={audio} controls autoPlay src={track.url} aria-label={`Ouvir ${track.title}`} className="h-10 w-full sm:w-80" onPlaying={() => setStatus("playing")} onPause={() => setStatus("paused")} onEnded={() => setStatus("paused")} onError={() => setStatus("error")} />}
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold sm:text-base">{track.artist || "TrackFoundry"}</p>
          <p role="status" className="mt-2 break-words text-xs text-muted-foreground">{status === "loading" ? "Abrindo prévia…" : status === "playing" ? "Tocando agora" : status === "error" ? "Este vídeo não permite prévia aqui." : status === "blocked" ? "Toque no vídeo para iniciar." : "Prévia pausada"}</p>
          <div className="mt-3 flex flex-wrap gap-1">
            <Button variant="secondary" size="icon" disabled={status === "error"} aria-label={status === "playing" ? "Pausar prévia" : "Reproduzir prévia"} title={status === "playing" ? "Pausar" : "Reproduzir"} onClick={toggle}>{status === "loading" ? <LoaderCircle className="animate-spin" /> : status === "playing" ? <Pause /> : <Play />}</Button>
            {track.sourceUrl && <Button asChild variant="ghost" size="icon"><a href={track.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Abrir prévia no YouTube" title="Abrir no YouTube"><ExternalLink /></a></Button>}
          </div>
        </div>
      </div>
    </div>
  </section>;
}