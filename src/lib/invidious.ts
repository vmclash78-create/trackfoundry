import { buildFileName } from "@/lib/tagger";
import type { MusicTrack } from "@/lib/music-search";

// Official clearnet instances, not a claim of guaranteed API availability.
// Discovery prioritizes operators currently advertising API + CORS support.
export const INVIDIOUS_INSTANCES = [
  "https://yt.chocolatemoo53.com",
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.tiekoetter.com",
];
const unavailable =
  "As instâncias públicas do YouTube estão indisponíveis ou bloquearam o acesso. Tente novamente mais tarde ou envie seus MP3s.";
const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export function videoToTrack(value: unknown): MusicTrack | null {
  const video = record(value);
  if (
    !video ||
    typeof video["videoId"] !== "string" ||
    !/^[\w-]{11}$/.test(video["videoId"]) ||
    typeof video["title"] !== "string" ||
    !video["title"] ||
    video["liveNow"] === true ||
    video["isUpcoming"] === true
  )
    return null;
  const id = video["videoId"];
  return {
    id: `youtube:${id}`,
    youtubeId: id,
    title: video["title"],
    artist: typeof video["author"] === "string" ? video["author"] : "YouTube",
    album: "",
    fileName: buildFileName("", video["title"], ""),
    url: "",
    sourceUrl: `https://www.youtube.com/watch?v=${id}`,
    imageUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    ...(typeof video["lengthSeconds"] === "number" &&
    Number.isFinite(video["lengthSeconds"]) &&
    video["lengthSeconds"] >= 0
      ? { duration: video["lengthSeconds"] }
      : {}),
  };
}

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return total >= 3600
    ? `${Math.floor(total / 3600)}:${String(minutes % 60).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
    : `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

export function audioFormats(value: unknown): string[] {
  const data = record(value);
  if (!data || !Array.isArray(data["adaptiveFormats"])) return [];
  return data["adaptiveFormats"]
    .map(record)
    .filter(
      (item) =>
        item &&
        typeof item["type"] === "string" &&
        item["type"].startsWith("audio/") &&
        typeof item["url"] === "string",
    )
    .sort((a, b) => Number(b?.["bitrate"] || 0) - Number(a?.["bitrate"] || 0))
    .flatMap((item) => {
      try {
        const url = new URL(String(item?.["url"]));
        return url.protocol === "https:" ? [url.href] : [];
      } catch {
        return [];
      }
    });
}

export function createInvidiousClient(
  options: {
    instances?: string[];
    fetcher?: typeof fetch;
    discover?: boolean;
    timeout?: number;
  } = {},
) {
  const fetcher = options.fetcher || fetch;
  const defaults = options.instances || INVIDIOUS_INSTANCES;
  let instances = [...defaults];
  let refreshed = 0;
  let discovering: Promise<void> | null = null;
  let preferred: string | null = null;

  async function request(url: string, signal: AbortSignal, timeout = options.timeout || 5000) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, timeout);
    try {
      const response = await fetcher(url, { signal: controller.signal, credentials: "omit" });
      if (!response.ok) throw new Error("Provider unavailable");
      // Parse within the timeout too: some instances respond with an HTML challenge.
      return (await response.json()) as unknown;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }

  async function discover(signal: AbortSignal) {
    if (options.discover === false || Date.now() - refreshed < 15 * 60 * 1000) return;
    if (!discovering)
      discovering = (async () => {
        try {
          const data = await request("https://api.invidious.io/instances.json", signal, 2500);
          if (Array.isArray(data)) {
            const available = data.flatMap((entry: unknown) => {
              if (!Array.isArray(entry)) return [];
              const info = record(entry[1]);
              if (
                !info ||
                info["api"] !== true ||
                info["cors"] !== true ||
                info["type"] !== "https" ||
                typeof info["uri"] !== "string"
              )
                return [];
              try {
                const url = new URL(info["uri"]);
                return url.protocol === "https:" &&
                  !url.username &&
                  !url.password &&
                  !url.port &&
                  !/^(localhost|\d[\d.]*)$/.test(url.hostname) &&
                  url.hostname.includes(".")
                  ? [url.origin]
                  : [];
              } catch {
                return [];
              }
            });
            instances = [...new Set([...available.slice(0, 6), ...defaults])];
          }
          refreshed = Date.now();
        } catch {
          /* Keep the documented fallback list; never substitute another catalog. */
        } finally {
          discovering = null;
        }
      })();
    await discovering;
    signal.throwIfAborted();
  }

  async function fallback<T>(
    path: string,
    signal: AbortSignal,
    read: (data: unknown, instance: string) => Promise<T> | T,
  ) {
    await discover(signal);
    for (const instance of [...new Set([...(preferred ? [preferred] : []), ...instances])]) {
      signal.throwIfAborted();
      try {
        const data = await request(`${instance}${path}`, signal);
        const result = await read(data, instance);
        preferred = instance;
        return result;
      } catch {
        signal.throwIfAborted();
      }
    }
    throw new Error(unavailable);
  }

  async function search(query: string, page: number, signal: AbortSignal) {
    const term = query.trim();
    if (!term) throw new Error("Digite o nome da música ou do artista.");
    const params = new URLSearchParams({
      q: term,
      page: String(page),
      type: "video",
      sort_by: "relevance",
      hl: "pt-BR",
    });
    return fallback(`/api/v1/search?${params}`, signal, (data) => {
      if (!Array.isArray(data)) throw new Error("Invalid search response");
      return {
        tracks: data.flatMap((value: unknown) => {
          const item = record(value);
          if (item?.["type"] !== "video") return [];
          const track = videoToTrack(value);
          return track ? [track] : [];
        }),
        hasMore: data.length >= 20,
        partial: false,
      };
    });
  }

  async function importLinks(links: string[], signal: AbortSignal) {
    const unique = [...new Set(links)];
    const tracks: MusicTrack[] = [];
    const failed: string[] = [];
    // Small batches avoid overwhelming volunteer instances.
    for (let i = 0; i < unique.length; i += 3) {
      const results = await Promise.allSettled(
        unique.slice(i, i + 3).map(async (link) => {
          const id = new URL(link).searchParams.get("v");
          if (!id || !/^[\w-]{11}$/.test(id)) throw new Error("Invalid video ID");
          return fallback(`/api/v1/videos/${id}`, signal, (data) => {
            const track = videoToTrack(data);
            if (!track || track.youtubeId !== id) throw new Error("Video unavailable");
            return track;
          });
        }),
      );
      signal.throwIfAborted();
      results.forEach((result, index) => {
        if (result.status === "fulfilled") tracks.push(result.value);
        else {
          const link = unique[i + index];
          if (link) failed.push(link);
        }
      });
    }
    if (!tracks.length && failed.length) throw new Error(unavailable);
    return { tracks: [...new Map(tracks.map((track) => [track.id, track])).values()], failed };
  }

  async function audio<T>(id: string, signal: AbortSignal, read: (url: string) => Promise<T>) {
    if (!/^[\w-]{11}$/.test(id)) throw new Error("Vídeo inválido.");
    return fallback(`/api/v1/videos/${id}?local=true`, signal, async (data) => {
      for (const url of audioFormats(data).slice(0, 3)) {
        try {
          return await read(url);
        } catch {
          signal.throwIfAborted();
        }
      }
      throw new Error("Audio unavailable");
    });
  }
  return { search, importLinks, audio };
}

let client: ReturnType<typeof createInvidiousClient> | null = null;
export function getInvidiousClient() {
  // No network or browser operations during SSR/module evaluation.
  client ??= createInvidiousClient();
  return client;
}
