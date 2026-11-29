import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Download, Link2, Search, Upload, Music2, ImagePlus, Sparkles } from "lucide-react";
import { buildFileName, tagMp3 } from "@/lib/tagger";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BeatGrab — Baixe MP3 com capa e prefixo" },
      { name: "description", content: "Cole um link ou envie um áudio, defina prefixo e logo, e baixe o MP3 com capa embutida." },
      { property: "og:title", content: "BeatGrab — MP3 com sua marca" },
      { property: "og:description", content: "Prefixo automático e logo como capa ID3 em cada download." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const BITRATES = ["320", "256", "192", "128"];

function Index() {
  const [tab, setTab] = useState<"link" | "search">("link");
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [bitrate, setBitrate] = useState("320");
  const [prefix, setPrefix] = useState("Prévia");
  const [album, setAlbum] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const audioInput = useRef<HTMLInputElement>(null);

  const onAudio = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  };
  const onLogo = (f: File | undefined) => {
    if (!f) return;
    setLogo(f);
    setLogoUrl(URL.createObjectURL(f));
  };

  const fetchLink = () => {
    setMsg(
      tab === "link"
        ? "Busca por links do YouTube/redes ainda não está conectada a um serviço de conversão. Por enquanto, envie o arquivo de áudio abaixo."
        : "A pesquisa de músicas ainda não está conectada a um serviço. Envie o arquivo de áudio abaixo.",
    );
  };

  const download = async () => {
    if (!file) return setMsg("Envie um arquivo de áudio MP3 primeiro.");
    setBusy(true);
    setMsg(null);
    try {
      const blob = await tagMp3(await file.arrayBuffer(), {
        title: prefix ? `${prefix} - ${title}` : title,
        artist,
        album: album || prefix,
        cover: logo ? await logo.arrayBuffer() : undefined,
      });
      const a = document.createElement("a");
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = buildFileName(prefix, title, bitrate);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMsg("Pronto! Download iniciado com capa e nome configurados.");
    } catch {
      setMsg("Não foi possível processar este arquivo. Use um MP3 válido.");
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full rounded-xl border border-input bg-background/60 px-4 py-3 outline-hidden focus:ring-2 focus:ring-ring";

  return (
    <main className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <header className="mb-10 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground"><Music2 className="h-5 w-5" /></div>
          <span className="font-display text-xl font-extrabold">BeatGrab</span>
        </header>

        <section className="mb-8 text-center">
          <h1 className="font-display text-4xl font-extrabold leading-tight md:text-6xl">
            Seu MP3, <span className="text-primary">com a sua marca.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">Prefixo automático no nome e sua logo como capa do álbum em cada música baixada.</p>
        </section>

        <div className="rounded-3xl border border-border bg-card p-5 md:p-8">
          <div className="mb-4 inline-flex rounded-xl bg-muted p-1">
            {(["link", "search"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                {t === "link" ? <Link2 className="h-4 w-4" /> : <Search className="h-4 w-4" />}
                {t === "link" ? "Colar link" : "Pesquisar"}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input aria-label="Link ou pesquisa" className={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === "link" ? "https://youtube.com/watch?v=..." : "Nome da música ou artista"} />
            <button onClick={fetchLink} className="shrink-0 rounded-xl bg-accent px-6 py-3 font-semibold text-accent-foreground">Buscar</button>
          </div>

          <button onClick={() => audioInput.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onAudio(e.dataTransfer.files[0]); }} className="mt-5 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border p-8 text-muted-foreground hover:border-primary">
            <Upload className="h-6 w-6" />
            {file ? <span className="text-foreground">{file.name}</span> : <span>Ou arraste / clique para enviar um MP3</span>}
          </button>
          <input ref={audioInput} type="file" accept="audio/mpeg,.mp3" hidden onChange={(e) => onAudio(e.target.files?.[0])} />

          <div className="mt-8 grid gap-6 md:grid-cols-[1fr_220px]">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">Título<input className={`${input} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="text-sm">Artista<input className={`${input} mt-1`} value={artist} onChange={(e) => setArtist(e.target.value)} /></label>
              <label className="text-sm">Prefixo do arquivo<input className={`${input} mt-1`} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Prévia, DJ Fulano, CD Verão..." /></label>
              <label className="text-sm">Álbum / CD<input className={`${input} mt-1`} value={album} onChange={(e) => setAlbum(e.target.value)} placeholder="Usa o prefixo se vazio" /></label>
              <div className="sm:col-span-2">
                <span className="text-sm">Qualidade MP3</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  {BITRATES.map((b) => (
                    <button key={b} onClick={() => setBitrate(b)} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${bitrate === b ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{b} kbps</button>
                  ))}
                </div>
              </div>
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-border bg-muted text-sm text-muted-foreground aspect-square">
              {logoUrl ? <img src={logoUrl} alt="Capa" className="h-full w-full object-cover" /> : (<><ImagePlus className="h-6 w-6" />Logo / capa</>)}
              <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => onLogo(e.target.files?.[0])} />
            </label>
          </div>

          <div className="mt-6 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
            Nome final: <span className="font-semibold text-foreground">{buildFileName(prefix, title, bitrate)}</span>
          </div>
          <button onClick={download} disabled={busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 font-display font-semibold text-primary-foreground disabled:opacity-60">
            {busy ? <Sparkles className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />} Baixar MP3 com capa
          </button>
          {msg && <p role="status" className="mt-4 text-center text-sm text-muted-foreground">{msg}</p>}
        </div>
      </div>
    </main>
  );
}
