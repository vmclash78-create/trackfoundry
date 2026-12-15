import { ImagePlus, Music2, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Customization } from "@/lib/downloads";

const modes = [
  { value: "prefix", label: "Só nome", Icon: Type },
  { value: "cover", label: "Só capa", Icon: ImagePlus },
  { value: "both", label: "Nome e capa", Icon: Music2 },
] as const;

export function Personalization({
  settings,
  onChange,
  logoUrl,
  busy,
}: {
  settings: Customization;
  onChange: (settings: Customization) => void;
  logoUrl: string | null;
  busy: boolean;
}) {
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <legend className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Personalizar para Pen Drive
      </legend>
      <div className="sf-pill-track grid grid-cols-3 gap-1 rounded-xl p-1">
        {modes.map(({ value, label, Icon }) => {
          const active = settings.mode === value;
          return (
            <button
              type="button"
              key={value}
              aria-pressed={active}
              onClick={() =>
                onChange({
                  ...settings,
                  mode: value,
                  numbered: value === "cover" ? false : settings.numbered,
                })
              }
              className={`flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[11px] font-medium transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border border-[#00DFA5]/60 bg-[#075A43]/25 text-foreground shadow-sm"
                  : "border border-transparent text-muted-foreground hover:bg-[#0B1915] hover:text-foreground"
              }`}
            >
              <Icon className={`size-3.5 ${active ? "text-[#00E5A8]" : ""}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <label className="block text-xs font-medium text-muted-foreground">
        Nome do DJ, loja ou prefixo
        <input
          className="sf-input mt-1.5"
          value={settings.prefix}
          disabled={settings.mode === "cover"}
          placeholder="Ex: [DJ Alex], Som Automotivo, Verão"
          onChange={(event) => onChange({ ...settings, prefix: event.target.value })}
        />
        <span className="mt-1.5 block text-[11px] font-normal text-muted-foreground/80">
          Aparece antes do nome do arquivo e no título no visor do som.
        </span>
      </label>
      <label className="sf-well flex cursor-pointer items-start gap-3 rounded-xl px-3.5 py-3 text-sm transition-colors hover:border-border">
        <Checkbox
          className="mt-0.5"
          checked={settings.numbered}
          disabled={settings.mode === "cover"}
          onCheckedChange={(checked) => onChange({ ...settings, numbered: checked === true })}
        />
        <span>
          <span className="block text-sm font-medium leading-none">Numeração sequencial</span>
          <span className="mt-1.5 block font-mono text-[11px] text-muted-foreground">
            01, 02, 03… · Mantém a ordem no som do carro e Pen Drive
          </span>
        </span>
      </label>
      {settings.mode !== "prefix" && (
        <div>
          <label
            className="mb-1.5 block text-xs font-medium text-muted-foreground"
            htmlFor="cover-upload"
          >
            Capa / logo do Pen Drive
          </label>
          <label className="group flex min-h-24 cursor-pointer items-center gap-3.5 rounded-xl border border-dashed border-[#29443C] bg-[#0A1512]/70 p-3.5 transition-colors hover:border-[#00DFA5]/70 hover:bg-[#0B1915] focus-within:ring-2 focus-within:ring-ring">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Capa personalizada"
                className="h-14 w-14 shrink-0 rounded-lg border border-[#29443C] object-cover"
              />
            ) : (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#29443C] bg-[#0B1915] text-[#00E5A8] transition-colors group-hover:border-[#00DFA5]/50">
                <ImagePlus className="h-6 w-6" />
              </span>
            )}
            <span className="min-w-0 text-sm">
              {settings.cover ? (
                <span className="block break-all font-medium text-foreground">
                  {settings.cover.name}
                </span>
              ) : (
                <span className="font-medium text-foreground">Escolher imagem</span>
              )}
              <span className="mt-1 block text-xs text-muted-foreground">
                PNG ou JPG · Gravada dentro de cada MP3
              </span>
            </span>
            <input
              id="cover-upload"
              aria-label="Enviar capa"
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => {
                const cover = event.target.files?.[0];
                if (cover) onChange({ ...settings, cover });
                event.target.value = "";
              }}
            />
          </label>
          {settings.cover && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1.5 h-8 rounded-lg text-xs text-muted-foreground hover:text-destructive"
              onClick={() => {
                const { cover: _cover, ...rest } = settings;
                onChange(rest);
              }}
            >
              <X className="size-3.5" />
              Remover capa
            </Button>
          )}
        </div>
      )}
    </fieldset>
  );
}
