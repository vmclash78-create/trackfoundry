import { getInvidiousClient } from "@/lib/invidious";
import { tagMp3 } from "@/lib/tagger";
import type { MusicTrack } from "@/lib/music-search";

async function fetchAudio(url: string, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(30000);
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, timeout]),
    credentials: "omit",
  });
  if (!response.ok) throw new Error("Áudio indisponível.");
  const type = response.headers.get("content-type") || "";
  if (type.includes("text/") || type.includes("json"))
    throw new Error("A fonte não retornou áudio.");
  return response.arrayBuffer();
}

export async function youtubePreview(id: string, signal: AbortSignal) {
  const bytes = await getInvidiousClient().audio(id, signal, (url) => fetchAudio(url, signal));
  signal.throwIfAborted();
  return URL.createObjectURL(new Blob([bytes]));
}

async function convertToMp3(bytes: ArrayBuffer, signal: AbortSignal): Promise<ArrayBuffer> {
  const context = new AudioContext({ sampleRate: 44100 });
  try {
    const decoded = await context.decodeAudioData(bytes);
    signal.throwIfAborted();
    const channels = Array.from({ length: Math.min(decoded.numberOfChannels, 2) }, (_, index) => {
      const values = decoded.getChannelData(index);
      return Int16Array.from(values, (value) => {
        const sample = Math.max(-1, Math.min(1, value));
        return Math.round(sample * (sample < 0 ? 32768 : 32767));
      });
    });
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const worker = new Worker(new URL("./mp3-encoder.worker.ts", import.meta.url), {
        type: "module",
      });
      const stop = () => {
        worker.terminate();
        signal.removeEventListener("abort", cancel);
      };
      const cancel = () => {
        stop();
        reject(new DOMException("Aborted", "AbortError"));
      };
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = (event: MessageEvent<{ bytes?: Uint8Array; error?: string }>) => {
        stop();
        if (event.data.bytes) resolve(new Uint8Array(event.data.bytes).buffer);
        else reject(new Error(event.data.error || "Conversão indisponível."));
      };
      worker.onerror = () => {
        stop();
        reject(new Error("Não foi possível converter o áudio neste navegador."));
      };
      worker.postMessage(
        { channels, sampleRate: decoded.sampleRate },
        channels.map((channel) => channel.buffer),
      );
    });
  } catch (error) {
    signal.throwIfAborted();
    throw new Error(
      error instanceof Error
        ? `Conversão MP3: ${error.message}`
        : "Formato de áudio não suportado neste navegador.",
    );
  } finally {
    await context.close();
  }
}

export async function youtubeMp3(track: MusicTrack, signal: AbortSignal): Promise<ArrayBuffer> {
  if (!track.youtubeId) throw new Error("Vídeo inválido.");
  // Re-resolve just before export: YouTube audio URLs expire. Retry another instance
  // if its metadata works but its actual audio endpoint is blocked.
  const bytes = await getInvidiousClient().audio(track.youtubeId, signal, (url) =>
    fetchAudio(url, signal),
  );
  const mp3 = await convertToMp3(bytes, signal);
  signal.throwIfAborted();
  let cover: ArrayBuffer | undefined;
  try {
    const response = await fetch(track.imageUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    if (response.ok && response.headers.get("content-type")?.startsWith("image/"))
      cover = await response.arrayBuffer();
  } catch {
    signal.throwIfAborted();
  }
  const tagged = await tagMp3(mp3, {
    title: track.title,
    artist: track.artist,
    album: track.album,
    cover,
  });
  return tagged.arrayBuffer();
}
