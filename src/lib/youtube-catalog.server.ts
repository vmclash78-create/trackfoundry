import { parseInnertubeSearch, youtubeTrack } from "@/lib/youtube-innertube";
import type { YoutubeTrack } from "@/lib/youtube-innertube";

const CLIENT = { clientName: "WEB", clientVersion: "2.20241201.00.00", hl: "pt", gl: "BR" };

async function getJson(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`YouTube respondeu ${response.status}`);
  return (await response.json()) as unknown;
}

export async function searchYoutube(query: string, continuation?: string) {
  const body = continuation
    ? { context: { client: CLIENT }, continuation }
    : { context: { client: CLIENT }, query, params: "EgIQAQ%3D%3D" };
  const data = await getJson("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseInnertubeSearch(data);
}

export async function lookupVideo(id: string): Promise<YoutubeTrack> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  const data = (await getJson(url)) as { title?: unknown; author_name?: unknown };
  if (typeof data.title !== "string" || !data.title) throw new Error("Vídeo indisponível");
  // oEmbed has no duration; try the search index for it without failing the import.
  let duration: number | undefined;
  try {
    const found = (await searchYoutube(id)).tracks.find((t) => t.youtubeId === id);
    duration = found?.duration;
  } catch {
    /* duration is optional */
  }
  return youtubeTrack(id, data.title, typeof data.author_name === "string" ? data.author_name : "", duration);
}
