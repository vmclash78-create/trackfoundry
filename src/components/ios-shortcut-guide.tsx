import { CheckCircle2, ExternalLink, Play, Share, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getIosShortcutRunUrl,
  getOfficialIosShortcutUrl,
  parseOfficialIcloudShortcutUrl,
} from "@/lib/ios-shortcut";

export interface IosShortcutGuideProps {
  /** Overrides VITE_IOS_SHORTCUT_URL when provided (validated for official iCloud links). */
  shortcutUrl?: string | null;
}

export function IosShortcutGuide({ shortcutUrl }: IosShortcutGuideProps) {
  const officialUrl =
    shortcutUrl !== undefined
      ? parseOfficialIcloudShortcutUrl(shortcutUrl)
      : getOfficialIosShortcutUrl();

  return (
    <div className="sf-panel-elevated sf-reveal sf-delay-2 mt-5 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#60A5FA]/40 bg-[#1E3A8A]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#93C5FD]">
            <Smartphone className="size-3 text-[#93C5FD]" />
            iOS 15+ · Atalhos da Apple
          </div>
          <h3 className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
            Atalho para iPhone
          </h3>
          <p className="max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Envie links de vídeos, fotos e músicas ao TrackFoundry pelo menu Compartilhar do seu
            iPhone.
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-stretch sm:items-end">
          {officialUrl ? (
            <>
              <Button
                asChild
                size="lg"
                className="sf-btn-electric h-11 gap-2 rounded-xl px-5 font-semibold text-white"
              >
                <a href={officialUrl} rel="noopener noreferrer">
                  <Smartphone className="size-4 text-white" />
                  <span className="text-white">Instalar no iPhone</span>
                  <ExternalLink className="size-3.5 text-white/90" />
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                className="mt-2 h-10 gap-2 rounded-xl border-[#60A5FA]/40 bg-[#1E3A8A]/10 px-4 text-[#93C5FD] hover:bg-[#1E3A8A]/20 hover:text-[#93C5FD]"
              >
                <a href={getIosShortcutRunUrl()} aria-label="Executar o atalho TrackFoundry no iPhone">
                  <Play className="size-3.5" />
                  Executar atalho
                </a>
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="lg"
              disabled
              aria-disabled="true"
              className="sf-btn-electric h-11 gap-2 rounded-xl px-5 font-semibold text-white disabled:opacity-70"
            >
              <Smartphone className="size-4 text-white" />
              <span className="text-white">Instalar no iPhone</span>
            </Button>
          )}
          <p className="mt-1.5 text-center text-[11px] text-muted-foreground sm:text-right">
            Depois de instalar, escolha TrackFoundry no menu Compartilhar.
          </p>
          {!officialUrl && (
            <p className="mt-1 text-center text-[11px] text-[#93C5FD]/90 sm:text-right">
              Publicação oficial no iCloud pendente de ativação pelo administrador.
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="sf-well rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <CheckCircle2 className="size-3.5 text-[#93C5FD]" />
            <span>Instalação</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Toque em <strong>Instalar no iPhone</strong>, escolha <strong>Obter Atalho</strong> no
            iCloud e confirme <strong>Adicionar Atalho</strong> no app Atalhos. Compatível com iPhone
            e iPad (iOS 15+).
          </p>
        </div>

        <div className="sf-well rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Share className="size-3.5 text-[#93C5FD]" />
            <span>Como usar após instalar</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Na mídia, toque em <strong>Compartilhar</strong> e selecione{" "}
            <strong>TrackFoundry</strong>. Vídeos e fotos salvam em <strong>Fotos</strong>; áudios
            MP3 vão para <strong>Arquivos</strong>.
          </p>
        </div>
      </div>

      <div className="sf-well mt-2.5 rounded-xl px-3.5 py-3">
        <p className="text-xs font-semibold text-foreground">Campo correto para baixar</p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          Se estiver configurando o atalho manualmente, obtenha{" "}
          <code className="rounded bg-[#0B1324] px-1 font-mono text-[#93C5FD]">downloadUrl</code>{" "}
          do dicionário e use-o na ação <strong>Obter Conteúdo de URL</strong>.{" "}
          <code className="font-mono">ok</code> só indica sucesso;{" "}
          <code className="font-mono">url</code> é um link temporário.
        </p>
      </div>
    </div>
  );
}
