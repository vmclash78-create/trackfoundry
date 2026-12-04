import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, ListMusic, LoaderCircle, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MusicTrack } from "@/lib/music-search";
import { suggestSetFn } from "@/lib/curation.functions";
import { reorderSet, type SetSuggestion } from "@/lib/set-order";

const moods = ["Esquenta", "Pico da festa", "Sunset", "Transição gradual", "Fim de baile"];
export function SetCuration({ tracks, busy, onApply }: { tracks: MusicTrack[]; busy: boolean; onApply: (tracks: MusicTrack[]) => void }) {
  const suggest = useServerFn(suggestSetFn);
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState("Esquenta");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ suggestion: SetSuggestion; tracks: MusicTrack[] } | null>(null);
  const current = result && result.tracks.length === tracks.length && result.tracks.every((track) => tracks.some((item) => item.id === track.id));
  const generate = async () => {
    if (loading || busy) return;
    setLoading(true); setError(null); setResult(null);
    const snapshot = [...tracks];
    try {
      const response = await suggest({ data: { mood, notes, tracks: snapshot.map((track) => ({ id: track.id, title: track.title, duration: track.duration ?? null })) } });
      if (!response.suggestion) { setError(response.error); return; }
      setResult({ suggestion: response.suggestion, tracks: reorderSet(snapshot, response.suggestion.order) });
    } catch { setError("Não foi possível consultar a IA. Sua lista não mudou."); }
    finally { setLoading(false); }
  };
  return <section aria-label="Curadoria do repertório" className="mt-5 border-y border-border py-5">
    <Button variant="outline" className="h-auto w-full justify-between whitespace-normal py-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open} disabled={busy}>
      <span className="flex items-center gap-2"><Sparkles className="text-primary" /> Ordenar repertório com IA</span>{open ? <X /> : <ListMusic />}
    </Button>
    {open && <div className="sf-fade mt-5 space-y-4">
      <h3 className="font-display text-xl font-semibold">Clima da pista</h3>
      <div className="flex flex-wrap gap-2">{moods.map((value) => <Button key={value} variant={mood === value ? "secondary" : "ghost"} size="sm" aria-pressed={mood === value} disabled={loading || busy} onClick={() => { setMood(value); setResult(null); }}>{value}</Button>)}</div>
      <label className="block text-sm">Observações do DJ<textarea className="sf-input mt-2 min-h-24 resize-y" maxLength={600} value={notes} disabled={loading || busy} onChange={(event) => { setNotes(event.target.value); setResult(null); }} placeholder="Ex.: começar com reggae leve e terminar com os remixes mais animados" /></label>
      <p className="text-xs text-muted-foreground">Sugestão pelos títulos e durações, sem análise de BPM ou áudio. Usa saldo de IA somente ao gerar.</p>
      {tracks.length < 2 && <p className="text-sm text-muted-foreground">Selecione pelo menos duas músicas na Minha lista.</p>}
      {tracks.length > 100 && <p className="text-sm text-destructive">Selecione até 100 faixas para esta sugestão.</p>}
      <Button disabled={loading || busy || tracks.length < 2 || tracks.length > 100} onClick={() => void generate()}>{loading ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{loading ? "Organizando repertório…" : "Sugerir ordem"}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && <div className="border-t border-border pt-4">
        <p className="text-sm leading-relaxed text-muted-foreground">{result.suggestion.explanation}</p>
        <ol className="my-4 max-h-72 overflow-y-auto">{result.tracks.map((track, index) => <li key={track.id} className="flex gap-3 border-b border-border py-2 text-sm"><span className="text-primary tabular-nums">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 break-words">{track.title}</span></li>)}</ol>
        {!current && <p role="status" className="mb-3 text-sm text-muted-foreground">Sua seleção mudou. Gere uma nova sugestão.</p>}
        <div className="flex flex-wrap gap-2"><Button disabled={busy || !current} onClick={() => { onApply(reorderSet(tracks, result.suggestion.order)); setResult(null); }}><Check /> Usar esta ordem</Button><Button variant="ghost" onClick={() => setResult(null)}><X /> Descartar</Button></div>
      </div>}
    </div>}
  </section>;
}