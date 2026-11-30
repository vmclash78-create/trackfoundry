import { searchMusic, type MusicTrack } from "@/lib/music-search";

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
  importLinks: (links: string[], signal: AbortSignal) => Promise<MusicTrack[]>;
}

// Replace this adapter when a conversion service has been selected. Private service
// credentials must stay in authenticated server functions, never in this module.
export function getYoutubeProvider(): YouTubeProvider | null {
  return null;
}

export const archiveProvider = { search: searchMusic };
