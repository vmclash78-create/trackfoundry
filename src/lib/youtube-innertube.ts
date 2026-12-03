import type { MusicTrack } from "@/lib/music-search";

export type YoutubeTrack = Omit<MusicTrack, "file">;
import { buildFileName } from "@/lib/tagger";
import { parseDuration } from "@/lib/music-search";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : null;
const runsText = (v: unknown): string => {
  const o = obj(v);
  if (!o) return "";
  if (typeof o["simpleText"] === "string") return o["simpleText"];
  const runs = o["runs"];
  return Array.isArray(runs) ? runs.map((r) => String(obj(r)?.["text"] ?? "")).join("") : "";
};

export function youtubeTrack(id: string, title: string, artist: string, duration?: number): YoutubeTrack {
  return {
    id: `youtube:${id}`,
    youtubeId: id,
    title,
    artist: artist || "YouTube",
    album: "",
    fileName: buildFileName("", title, ""),
    url: "",
    sourceUrl: `https://www.youtube.com/watch?v=${id}`,
    imageUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    ...(duration === undefined ? {} : { duration }),
  };
}

/** Extracts video results and the continuation token from a YouTube search response. */
export function parseInnertubeSearch(data: unknown): { tracks: YoutubeTrack[]; continuation: string | null } {
  const tracks: YoutubeTrack[] = [];
  let continuation: string | null = null;
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    const o = obj(node);
    if (!o) return;
    const video = obj(o["videoRenderer"]);
    if (video && typeof video["videoId"] === "string" && /^[\w-]{11}$/.test(video["videoId"])) {
      const title = runsText(video["title"]);
      const live = JSON.stringify(video["badges"] ?? "").includes("LIVE");
      const length = runsText(video["lengthText"]);
      if (title && !live && length) {
        const seconds = parseDuration(length);
        tracks.push(youtubeTrack(video["videoId"], title, runsText(video["ownerText"]), seconds));
      }
      return;
    }
    const command = obj(o["continuationCommand"]);
    if (command && typeof command["token"] === "string") continuation = command["token"];
    Object.values(o).forEach(walk);
  };
  walk(data);
  return { tracks: [...new Map(tracks.map((t) => [t.id, t])).values()], continuation };
}
