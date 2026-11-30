export function buildFileName(prefix: string, title: string, bitrate: string): string {
  const clean = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const p = clean(prefix);
  const t = clean(title) || "musica";
  const base = p ? `${p} - ${t}` : t;
  return `${base}${bitrate ? ` (${bitrate}kbps)` : ""}.mp3`;
}

export async function tagMp3(
  audio: ArrayBuffer,
  opts: { title: string; artist: string; album: string; cover?: ArrayBuffer | undefined },
): Promise<Blob> {
  const { ID3Writer } = await import("browser-id3-writer");
  const w = new ID3Writer(audio);
  if (opts.title) w.setFrame("TIT2", opts.title);
  if (opts.artist) w.setFrame("TPE1", [opts.artist]);
  if (opts.album) w.setFrame("TALB", opts.album);
  if (opts.cover) w.setFrame("APIC", { type: 3, data: opts.cover, description: "Capa" });
  w.addTag();
  return w.getBlob();
}

export type ApplyMode = "prefix" | "cover" | "both";

export function numberedName(name: string, sequence?: number): string {
  return sequence === undefined ? name : `${String(sequence).padStart(2, "0")} - ${name}`;
}

export function applicationOptions(mode: ApplyMode, prefix: string, title: string) {
  const applyName = mode !== "cover";
  return {
    applyName,
    applyCover: mode !== "prefix",
    title: applyName && prefix.trim() ? `${prefix.trim()} - ${title}` : title,
  };
}

export async function prepareMp3(
  audio: ArrayBuffer,
  opts: {
    mode: ApplyMode;
    prefix: string;
    title: string;
    artist: string;
    album: string;
    originalName: string;
    cover?: ArrayBuffer | undefined;
    sequence?: number;
  },
): Promise<{ blob: Blob; name: string }> {
  const { parseBuffer } = await import("music-metadata");
  const metadata = await parseBuffer(new Uint8Array(audio), { mimeType: "audio/mpeg" });
  if (metadata.format.container !== "MPEG" || metadata.format.codec?.includes("Layer 3") !== true) {
    throw new Error("Use um arquivo MP3 válido.");
  }
  const title = opts.title || metadata.common.title || "musica";
  const rules = applicationOptions(opts.mode, opts.prefix, title);
  if (rules.applyCover && !opts.cover) throw new Error("Envie uma foto/capa para este modo.");
  const picture = metadata.common.picture?.[0];
  const originalCover = picture ? new Uint8Array(picture.data).buffer : undefined;
  const blob = await tagMp3(audio, {
    title: rules.applyName ? rules.title : metadata.common.title || opts.title,
    artist: rules.applyName
      ? opts.artist || metadata.common.artist || ""
      : metadata.common.artist || opts.artist,
    album: rules.applyName
      ? opts.album || metadata.common.album || ""
      : metadata.common.album || opts.album,
    cover: rules.applyCover ? opts.cover : originalCover,
  });
  return {
    blob,
    name: rules.applyName
      ? numberedName(buildFileName(opts.prefix, title, ""), opts.sequence)
      : opts.originalName,
  };
}
