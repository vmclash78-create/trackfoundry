import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function IosShortcutGuide() {
  const [origin, setOrigin] = useState("https://seu-site.com");
  const [mode, setMode] = useState<"native" | "browser">("native");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const apiEndpoint = `${origin}/api/shortcut`;
  const shortcutTemplateUrl = `${origin}/api/shortcut?url=&format=auto&download=1`;
  const webDeepLinkUrl = `${origin}/?area=direct&url=`;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      /* Clipboard permission unavailable */
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mx-auto mt-4 flex h-9 gap-2 rounded-full border-border/80 bg-card/75 px-4 text-xs font-medium text-muted-foreground hover:border-primary/45 hover:text-foreground"
        >
          <Smartphone className="size-3.5 text-primary" />
          <span>Usar no iPhone (Atalho iOS)</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sf-panel-elevated max-h-[88vh] max-w-xl overflow-y-auto rounded-2xl border-border/90 p-5 text-foreground sm:p-6">
        <DialogHeader>
          <div className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/30 bg-primary/12 px-2.5 py-0.5 text-[11px] font-medium text-primary">
            <Smartphone className="size-3" />
            iOS Shortcuts · Folha de Compartilhar
          </div>
          <DialogTitle className="font-display text-xl font-bold">
            Atalho para iPhone (iOS)
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Conecte o app <strong>Atalhos</strong> do iPhone direto ao seu servidor TrackFoundry
            para baixar vídeos, fotos e MP3 sem sair do Instagram, TikTok, Pinterest ou YouTube.
          </DialogDescription>
        </DialogHeader>

        <div className="sf-well rounded-xl p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Endpoint da API do Atalho
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 rounded-lg px-2 text-xs text-primary"
              onClick={() => void copyText("endpoint", apiEndpoint)}
            >
              {copiedKey === "endpoint" ? (
                <>
                  <Check className="size-3" /> Copiado
                </>
              ) : (
                <>
                  <Copy className="size-3" /> Copiar
                </>
              )}
            </Button>
          </div>
          <p className="break-all font-mono text-xs text-foreground">{apiEndpoint}</p>
        </div>

        <div className="sf-pill-track grid grid-cols-2 gap-1 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setMode("native")}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              mode === "native"
                ? "border border-primary/45 bg-primary/18 text-foreground"
                : "border border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Nativo (Galeria / Arquivos)
          </button>
          <button
            type="button"
            onClick={() => setMode("browser")}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              mode === "browser"
                ? "border border-primary/45 bg-primary/18 text-foreground"
                : "border border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Rápido (Abrir no Safari)
          </button>
        </div>

        {mode === "native" ? (
          <div className="space-y-2.5 text-xs leading-relaxed">
            <p className="text-muted-foreground">
              No app <strong>Atalhos</strong> do iPhone, crie um novo atalho com estes 4 blocos:
            </p>
            <ol className="space-y-2">
              <li className="sf-well rounded-xl p-3">
                <span className="font-mono text-[11px] text-primary">01 · Entrada</span>
                <p className="mt-0.5 font-medium text-foreground">
                  Ative “Mostrar na Folha de Compartilhamento” e receba <strong>URLs</strong>.
                </p>
              </li>
              <li className="sf-well rounded-xl p-3">
                <span className="font-mono text-[11px] text-primary">02 · Menu (opcional)</span>
                <p className="mt-0.5 font-medium text-foreground">
                  Use <strong>Escolher do Menu</strong> com as opções: <code>auto</code>{" "}
                  (recomendado), <code>video</code>, <code>audio</code> ou <code>photo</code>.
                </p>
              </li>
              <li className="sf-well rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-primary">
                    03 · Obter Conteúdo de URL
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText("tpl", shortcutTemplateUrl)}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    {copiedKey === "tpl" ? (
                      <Check className="size-3" />
                    ) : (
                      <Copy className="size-3" />
                    )}
                    {copiedKey === "tpl" ? "Copiado" : "Copiar modelo"}
                  </button>
                </div>
                <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                  {origin}/api/shortcut?url=
                  <span className="text-primary">[Entrada do Atalho]</span>&amp;format=
                  <span className="text-primary">[auto|video|audio|photo]</span>&amp;download=1
                </p>
              </li>
              <li className="sf-well rounded-xl p-3">
                <span className="font-mono text-[11px] text-primary">04 · Salvar mídia</span>
                <p className="mt-0.5 font-medium text-foreground">
                  Conecte a ação <strong>Salvar no Álbum de Fotos</strong> (vídeo/foto) ou{" "}
                  <strong>Salvar Arquivo</strong> (MP3).
                </p>
              </li>
            </ol>
            <p className="text-[11px] text-muted-foreground">
              Dica: depois de montar no iPhone, toque em{" "}
              <strong>Compartilhar → Copiar Link do iCloud</strong> para gerar seu link instalável{" "}
              <code>icloud.com/shortcuts/...</code> (como no RoutineHub).
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 text-xs leading-relaxed">
            <p className="text-muted-foreground">
              Se preferir um atalho de apenas 1 ação que já abre o TrackFoundry preenchido com o
              link compartilhado:
            </p>
            <div className="sf-well rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-primary">Ação: Abrir URL</span>
                <button
                  type="button"
                  onClick={() => void copyText("web", webDeepLinkUrl)}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  {copiedKey === "web" ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copiedKey === "web" ? "Copiado" : "Copiar modelo"}
                </button>
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                {webDeepLinkUrl}
                <span className="text-primary">[Entrada do Atalho]</span>
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="h-8 rounded-lg text-xs">
              <a href="/api/shortcut" target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                Testar JSON da API (/api/shortcut)
              </a>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
