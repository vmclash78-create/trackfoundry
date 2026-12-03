import { describe, expect, it } from "vitest";
import { parseInnertubeSearch } from "@/lib/youtube-innertube";

describe("server-side YouTube search parsing", () => {
  it("returns real video results with duration and the next-page token, skipping lives", () => {
    const data = {
      contents: [
        { videoRenderer: { videoId: "GpKMTSTVqm0", title: { runs: [{ text: "MELÔ DO AMOR - EMMANUEL CORTES ( REGGAE REMIX 2026)" }] }, lengthText: { simpleText: "2:45" }, ownerText: { runs: [{ text: "Bila Remix" }] } } },
        { videoRenderer: { videoId: "aaaaaaaaaaa", title: { runs: [{ text: "Ao vivo" }] } } },
        { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "NEXT" } } } },
      ],
    };
    const result = parseInnertubeSearch(data);
    expect(result.continuation).toBe("NEXT");
    expect(result.tracks).toHaveLength(1);
    expect(result.tracks[0]).toMatchObject({ youtubeId: "GpKMTSTVqm0", artist: "Bila Remix", duration: 165 });
  });
});
