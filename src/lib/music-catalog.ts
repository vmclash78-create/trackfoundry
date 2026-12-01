import { searchMusic, type MusicTrack } from "@/lib/music-search";
import { getInvidiousClient } from "@/lib/invidious";

export interface YouTubeProvider {
  search: (
    query: string,
    page: number,
    signal: AbortSignal,
  ) => Promise<{
    tracks: MusicTrack[];
    hasMore: boolean;
    partial: boolean;
  }>;
  importLinks: (
    links: string[],
    signal: AbortSignal,
  ) => Promise<{ tracks: MusicTrack[]; failed: string[] }>;
}

// Public APIs need no credentials. A future private provider must stay server-side.
export function getYoutubeProvider(): YouTubeProvider {
  return getInvidiousClient();
}

export const archiveProvider = { search: searchMusic };
