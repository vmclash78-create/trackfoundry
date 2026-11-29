export function buildFileName(prefix: string, title: string, bitrate: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim();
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
