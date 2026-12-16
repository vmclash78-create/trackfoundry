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
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00DFA5]/40 bg-[#075A43]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#00E5A8]">
            <Smartphone className="size-3 text-[#00E5A8]" />
            iOS 15+ · Atalhos da Apple
          </div>
          <h3 className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
            Atalho para iPhone
          </h3>
          <p className="max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Baixe vídeos, fotos e músicas diretamente pelo menu Compartilhar do seu iPhone com o
            TrackFoundry.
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
                className="mt-2 h-10 gap-2 rounded-xl border-[#00DFA5]/40 bg-[#075A43]/10 px-4 text-[#00E5A8] hover:bg-[#075A43]/20 hover:text-[#00E5A8]"
              >
                <a href={getIosShortcutRunUrl()} aria-label="Abrir o atalho TrackFoundry no iPhone">
                  <Play className="size-3.5" />
                  Abrir TrackFoundry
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
              <span className="text-white">Usar no iPhone (Atalho iOS)</span>
            </Button>
          )}
          <p className="mt-1.5 text-center text-[11px] text-muted-foreground sm:text-right">
            Instale uma vez e depois abra direto pelo app Atalhos.
          </p>
          {!officialUrl && (
            <p className="mt-1 text-center text-[11px] text-[#00E5A8]/90 sm:text-right">
              Publicação oficial no iCloud pendente de ativação pelo administrador.
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="sf-well rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <CheckCircle2 className="size-3.5 text-[#00E5A8]" />
            <span>Compatibilidade</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Compatível com iPhone e iPad (iOS 15 ou superior) usando o aplicativo oficial Atalhos da
            Apple.
          </p>
        </div>

        <div className="sf-well rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Share className="size-3.5 text-[#00E5A8]" />
            <span>Como usar após instalar</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Toque em <strong>Compartilhar</strong> em qualquer mídia e selecione{" "}
            <strong>TrackFoundry</strong>. Vídeos e fotos salvam em <strong>Fotos</strong>; áudios
            MP3 vão para <strong>Arquivos</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}
