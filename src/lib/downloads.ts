import { buildFileName, numberedName, prepareMp3, type ApplyMode } from "@/lib/tagger";
import type { MusicTrack } from "@/lib/music-search";

export interface Customization {
  mode: ApplyMode;
  prefix: string;
  numbered: boolean;
  cover?: File;
}
export type ExportMode = "zip" | "individual";

export function shouldSuggestZip(mobile: boolean, count: number) {
  return mobile && count > 15;
}

export function outputName(track: MusicTrack, settings?: Customization, index = 0) {
  if (!settings || settings.mode === "cover") return track.fileName;
  return numberedName(
    buildFileName(settings.prefix, track.title, ""),
    settings.numbered ? index + 1 : undefined,
  );
}

export function uniqueName(name: string, used: Set<string>) {
  let candidate = name;
  let number = 2;
  while (used.has(candidate.toLocaleLowerCase())) {
    candidate = name.replace(/(\.mp3)?$/i, ` (${number++}).mp3`);
  }
  used.add(candidate.toLocaleLowerCase());
  return candidate;
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function prepareTrack(
  track: MusicTrack,
  signal: AbortSignal,
  settings?: Customization,
  index = 0,
) {
  signal.throwIfAborted();
  let audio: ArrayBuffer;
  if (track.file) audio = await track.file.arrayBuffer();
  else if (track.youtubeId) {
    const { youtubeMp3 } = await import("@/lib/youtube-audio");
    audio = await youtubeMp3(track, signal);
  } else {
    const response = await fetch(track.url, { signal });
    if (!response.ok) throw new Error("Áudio indisponível na fonte.");
    audio = await response.arrayBuffer();
  }
  signal.throwIfAborted();
  // Existing MP3s stay byte-for-byte original. YouTube audio is converted to actual
  // MP3 first, retaining its original video title/channel and available thumbnail.
  if (!settings) return { blob: new Blob([audio], { type: "audio/mpeg" }), name: track.fileName };
  const cover = settings.cover ? await settings.cover.arrayBuffer() : undefined;
  return prepareMp3(audio, {
    mode: settings.mode,
    prefix: settings.prefix,
    title: track.title,
    artist: track.artist,
    album: track.album,
    originalName: track.fileName,
    cover,
    ...(settings.numbered && settings.mode !== "cover" ? { sequence: index + 1 } : {}),
  });
}

export async function exportTracks(options: {
  tracks: MusicTrack[];
  mode: ExportMode;
  signal: AbortSignal;
  settings?: Customization;
  onProgress: (current: number, total: number, title: string) => void;
}) {
  const { tracks, mode, signal, settings, onProgress } = options;
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  const failed: string[] = [];
  let completed = 0;
  for (const [index, track] of tracks.entries()) {
    signal.throwIfAborted();
    onProgress(index + 1, tracks.length, track.title);
    try {
      const result = await prepareTrack(track, signal, settings, index);
      signal.throwIfAborted();
      const name = uniqueName(result.name, used);
      if (mode === "zip" && tracks.length > 1) {
        entries[name] = new Uint8Array(await result.blob.arrayBuffer());
      } else {
        saveFile(result.blob, name);
      }
      completed++;
    } catch (error) {
      if (signal.aborted) throw error;
      failed.push(track.title);
      if (tracks.length === 1) throw error;
    }
    if (mode === "individual" && index < tracks.length - 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 750));
    }
  }
  signal.throwIfAborted();
  if (mode === "zip" && tracks.length > 1 && completed) {
    const { zip } = await import("fflate");
    const bytes = await new Promise<Uint8Array>((resolve, reject) =>
      zip(entries, { level: 0 }, (error, data) => (error ? reject(error) : resolve(data))),
    );
    signal.throwIfAborted();
    saveFile(
      new Blob([new Uint8Array(bytes).buffer], { type: "application/zip" }),
      "TrackFoundry - repertório.zip",
    );
  }
  return { completed, failed };
}
