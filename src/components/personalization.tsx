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
  count,
  onApply,
}: {
  settings: Customization;
  onChange: (settings: Customization) => void;
  logoUrl: string | null;
  busy: boolean;
  count: number;
  onApply: () => void;
}) {
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <legend className="mb-3 text-sm font-semibold">Personalização</legend>
      <div className="grid grid-cols-3 gap-1.5">
        {modes.map(({ value, label, Icon }) => (
          <Button
            key={value}
            variant={settings.mode === value ? "default" : "outline"}
            aria-pressed={settings.mode === value}
            className="h-auto min-h-12 flex-col gap-1 px-1 py-2 text-xs"
            onClick={() =>
              onChange({
                ...settings,
                mode: value,
                numbered: value === "cover" ? false : settings.numbered,
              })
            }
          >
            <Icon />
            {label}
          </Button>
        ))}
      </div>
      <label className="block text-sm font-medium">
        Prefixo do DJ / gravador
        <input
          className="sf-input mt-2"
          value={settings.prefix}
          disabled={settings.mode === "cover"}
          placeholder="[DJ Nome], Gravador, Prévia, CD..."
          onChange={(event) => onChange({ ...settings, prefix: event.target.value })}
        />
      </label>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={settings.numbered}
          disabled={settings.mode === "cover"}
          onCheckedChange={(checked) => onChange({ ...settings, numbered: checked === true })}
        />
        <span>
          Numeração sequencial
          <span className="mt-1 block text-xs text-muted-foreground">
            01, 02, 03… · Ordem da seleção
          </span>
        </span>
      </label>
      {settings.mode !== "prefix" && (
        <div>
          <label className="mb-2 block text-sm font-medium" htmlFor="cover-upload">
            Capa / logo
          </label>
          <label className="group flex min-h-28 cursor-pointer items-center gap-4 rounded-md border border-dashed border-border bg-muted/40 p-4 transition-colors hover:border-primary focus-within:ring-2 focus-within:ring-ring">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Capa personalizada"
                className="h-16 w-16 rounded object-cover"
              />
            ) : (
              <ImagePlus className="h-8 w-8 shrink-0 text-primary" />
            )}
            <span className="min-w-0 text-sm">
              {settings.cover ? (
                <span className="block break-all">{settings.cover.name}</span>
              ) : (
                "Escolher imagem"
              )}
              <span className="mt-1 block text-xs text-muted-foreground">
                PNG ou JPG · Capa ID3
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
              className="mt-1"
              onClick={() => {
                const { cover: _cover, ...rest } = settings;
                onChange(rest);
              }}
            >
              <X />
              Remover capa
            </Button>
          )}
        </div>
      )}
      <Button className="w-full" variant="secondary" disabled={!count} onClick={onApply}>
        <Music2 />
        {count > 1 ? "Aplicar a Todas" : "Aplicar à Faixa"}
      </Button>
    </fieldset>
  );
}
