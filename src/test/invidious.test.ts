// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { audioFormats, createInvidiousClient, formatDuration, videoToTrack } from "@/lib/invidious";

const title = "MELÔ DO AMOR - EMMANUEL CORTES ( REGGAE REMIX 2026)";
const video = {
  type: "video",
  videoId: "dQw4w9WgXcQ",
  title,
  author: "Emmanuel Cortes",
  lengthSeconds: 203,
};
const first = "https://first.example";
const second = "https://second.example";
const signal = () => new AbortController().signal;
const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });

describe("YouTube via public Invidious", () => {
  it("keeps the exact original 2026 title, official thumbnail, channel and duration", () => {
    expect(videoToTrack(video)).toMatchObject({
      id: "youtube:dQw4w9WgXcQ",
      youtubeId: "dQw4w9WgXcQ",
      title,
      artist: "Emmanuel Cortes",
      duration: 203,
      imageUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      url: "",
    });
  });
  it("formats video durations including hours", () => {
    expect(formatDuration(203)).toBe("3:23");
    expect(formatDuration(3605)).toBe("1:00:05");
  });
  it("passes the full recent-release query unchanged and falls back after a blocked API", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Endpoint disabled", { status: 403 }))
      .mockResolvedValueOnce(json([video]));
    const client = createInvidiousClient({ instances: [first, second], discover: false, fetcher });
    const result = await client.search(title, 1, signal());
    expect(result.tracks[0]?.title).toBe(title);
    const initial = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(initial.searchParams.get("q")).toBe(title);
    expect(initial.searchParams.get("type")).toBe("video");
    expect(initial.searchParams.get("sort_by")).toBe("relevance");
    expect(String(fetcher.mock.calls[1]?.[0])).toContain(second);
    fetcher.mockResolvedValueOnce(json([video]));
    await client.search(title, 2, signal());
    expect(new URL(String(fetcher.mock.calls[2]?.[0])).origin).toBe(second);
    expect(new URL(String(fetcher.mock.calls[2]?.[0])).searchParams.get("page")).toBe("2");
  });
  it("prioritizes API/CORS-capable instances from the official directory", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json([
          ["api.example", { api: true, cors: true, type: "https", uri: "https://api.example" }],
          [
            "disabled.example",
            { api: false, cors: true, type: "https", uri: "https://disabled.example" },
          ],
        ]),
      )
      .mockResolvedValueOnce(json([video]));
    const client = createInvidiousClient({ instances: [first], fetcher });
    await client.search(title, 1, signal());
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://api.invidious.io/instances.json");
    expect(new URL(String(fetcher.mock.calls[1]?.[0])).origin).toBe("https://api.example");
  });
  it("imports multiple links into real metadata once per video and retains successful partial imports", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("jNQXAC9IVRw"))
        return json({ ...video, videoId: "jNQXAC9IVRw", title: "Second track" });
      if (url.includes("aaaaaaaaaaa")) return new Response("Not available", { status: 404 });
      return json(video);
    });
    const client = createInvidiousClient({ instances: [first], discover: false, fetcher });
    const links = [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=jNQXAC9IVRw",
      "https://www.youtube.com/watch?v=aaaaaaaaaaa",
    ];
    const result = await client.importLinks([...links, links[0] || ""], signal());
    expect(result.tracks.map((track) => track.youtubeId)).toEqual(["dQw4w9WgXcQ", "jNQXAC9IVRw"]);
    expect(result.failed).toEqual([links[2]]);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("does not disguise unavailable YouTube APIs as an unrelated catalog", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("Forbidden", { status: 403 }));
    const client = createInvidiousClient({ instances: [first, second], discover: false, fetcher });
    await expect(client.search(title, 1, signal())).rejects.toThrow(
      "As instâncias públicas do YouTube estão indisponíveis",
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("falls back when metadata is valid but its audio stream cannot be downloaded", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({
          adaptiveFormats: [
            { type: "audio/webm", bitrate: "128000", url: "https://blocked.example/audio" },
          ],
        }),
      )
      .mockResolvedValueOnce(
        json({
          adaptiveFormats: [
            { type: "audio/mp4", bitrate: "128000", url: "https://working.example/audio" },
          ],
        }),
      );
    const client = createInvidiousClient({ instances: [first, second], discover: false, fetcher });
    const read = vi
      .fn<(url: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error("Blocked audio"))
      .mockResolvedValueOnce("audio bytes");
    expect(await client.audio(video.videoId, signal(), read)).toBe("audio bytes");
    expect(read.mock.calls.map(([url]) => url)).toEqual([
      "https://blocked.example/audio",
      "https://working.example/audio",
    ]);
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("local=true");
  });
  it("filters video streams and non-HTTPS audio instead of treating them as MP3", () => {
    expect(
      audioFormats({
        adaptiveFormats: [
          { type: "video/mp4", url: "https://example.com/video" },
          { type: "audio/webm", url: "http://example.com/audio" },
          { type: "audio/mp4", url: "https://example.com/audio" },
        ],
      }),
    ).toEqual(["https://example.com/audio"]);
  });
  it("cancels without making a fallback request", async () => {
    const abort = new AbortController();
    abort.abort();
    const fetcher = vi.fn<typeof fetch>();
    const client = createInvidiousClient({ instances: [first, second], discover: false, fetcher });
    await expect(client.search(title, 1, abort.signal)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
