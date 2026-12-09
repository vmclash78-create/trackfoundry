import { useEffect, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, Music2, Pause, Play, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";

export function PreviewPlayer({ track, onClose }: { track: MusicTrack; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<"loading" | "playing" | "paused" | "blocked" | "error">("loading");
  const [expanded, setExpanded] = useState(false);
  const [origin, setOrigin] = useState("");
  const command = (func: string) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "https://www.youtube.com");
  useEffect(() => {
    setOrigin(window.location.origin);
    if (!track.youtubeId) {
      void audio.current?.play().catch(() => setStatus("blocked"));
      return;
    }
    if (!expanded) return;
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
  }, [track.youtubeId, expanded]);
  const toggle = () => {
    if (track.youtubeId && !expanded) { setStatus("loading"); setExpanded(true); return; }
    if (track.youtubeId) command(status === "playing" ? "pauseVideo" : "playVideo");
    else if (status === "playing") audio.current?.pause();
    else void audio.current?.play().catch(() => setStatus("blocked"));
  };
  return <section aria-label="Player de prévia" className="sf-fade fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)_+_12px)] z-40 mx-auto max-w-2xl rounded-2xl border border-primary/30 bg-card/95 shadow-xl backdrop-blur-md">
    {track.youtubeId && expanded && <div className="border-b border-border p-3">
      <div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">O vídeo precisa ficar visível para tocar pelo YouTube.</p><Button variant="ghost" size="icon" aria-label="Recolher vídeo e pausar" onClick={() => { command("pauseVideo"); setExpanded(false); setStatus("paused"); }}><ChevronDown /></Button></div>
      {origin && <iframe ref={frame} title={`Prévia de ${track.title}`} width="320" height="200" className="mx-auto h-[200px] w-full max-w-[356px] rounded-lg border-0" src={`https://www.youtube.com/embed/${encodeURIComponent(track.youtubeId)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(origin)}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen onLoad={() => {
        frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "trackfoundry" }), "https://www.youtube.com");
        for (const event of ["onReady", "onStateChange", "onError", "onAutoplayBlocked"]) frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: [event] }), "https://www.youtube.com");
        command("playVideo");
      }} />}
    </div>}
    {!track.youtubeId && <audio ref={audio} autoPlay src={track.url} onPlaying={() => setStatus("playing")} onPause={() => setStatus("paused")} onEnded={() => setStatus("paused")} onError={() => setStatus("error")} />}
    <div className="flex h-16 items-center gap-2 px-2 sm:gap-3 sm:px-3">
      {track.imageUrl ? <img src={track.imageUrl} alt="" width="44" height="44" className="size-11 shrink-0 rounded-lg object-cover" /> : <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-secondary"><Music2 className="size-5 text-primary" /></div>}
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{track.title}</p><p role="status" className="mt-0.5 truncate text-[11px] text-muted-foreground">{track.youtubeId && !expanded ? "YouTube · Abrir vídeo para ouvir" : status === "loading" ? "Abrindo prévia…" : status === "playing" ? track.artist || "Tocando agora" : status === "error" ? "Prévia indisponível" : status === "blocked" ? "Toque no vídeo para iniciar" : "Prévia pausada"}</p></div>
      <Button variant="secondary" size="icon" className="size-9 shrink-0 rounded-full active:scale-[0.97]" disabled={status === "error"} aria-label={track.youtubeId && !expanded ? "Abrir vídeo para ouvir" : status === "playing" ? "Pausar prévia" : "Reproduzir prévia"} onClick={toggle}>{status === "loading" && (!track.youtubeId || expanded) ? <LoaderCircle className="animate-spin" /> : status === "playing" ? <Pause /> : <Play />}</Button>
      {track.sourceUrl && <Button asChild variant="ghost" size="icon" className="size-8 shrink-0"><a href={track.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Abrir prévia no YouTube" title="Abrir no YouTube"><ExternalLink /></a></Button>}
      <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Fechar prévia" onClick={onClose}><X /></Button>
    </div>
  </section>;
}
