import { searchMusic, type MusicTrack } from "@/lib/music-search";
import { importYoutubeFn, searchYoutubeFn } from "@/lib/youtube.functions";

export interface YouTubeProvider {
  search: (
    query: string,
    page: number,
    signal: AbortSignal,
  ) => Promise<{ tracks: MusicTrack[]; hasMore: boolean; partial: boolean }>;
  importLinks: (
    links: string[],
    signal: AbortSignal,
  ) => Promise<{ tracks: MusicTrack[]; failed: string[] }>;
}

// Search and link metadata go through the app server: browsers are blocked by CORS/403.
const continuations = new Map<string, string>();
const provider: YouTubeProvider = {
  async search(query, page, signal) {
    const term = query.trim();
    if (!term) throw new Error("Digite o nome da música ou do artista.");
    const token = page > 1 ? continuations.get(term) : undefined;
    const result = await searchYoutubeFn({
      data: { query: term, ...(token ? { continuation: token } : {}) },
      signal,
    });
    if (result.error) throw new Error(result.error);
    if (result.continuation) continuations.set(term, result.continuation);
    else continuations.delete(term);
    return { tracks: result.tracks, hasMore: !!result.continuation, partial: false };
  },
  async importLinks(links, signal) {
    const byId = new Map(links.map((link) => [new URL(link).searchParams.get("v") || "", link]));
    const result = await importYoutubeFn({ data: { ids: [...byId.keys()] }, signal });
    return { tracks: result.tracks, failed: result.failed.map((id) => byId.get(id) || id) };
  },
};

export function getYoutubeProvider(): YouTubeProvider {
  return provider;
}

export const archiveProvider = { search: searchMusic };
