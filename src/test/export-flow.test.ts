// @vitest-environment node
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseBuffer } from "music-metadata";
import {
  outputName,
  prepareTrack,
  shouldSuggestZip,
  uniqueName,
  type Customization,
} from "@/lib/downloads";
import { parseYoutubeLinks } from "@/lib/youtube-links";
import { parseDuration, type MusicTrack } from "@/lib/music-search";

const track: MusicTrack = {
  id: "test",
  title: "Minha Música",
  artist: "DJ",
  album: "CD",
  fileName: "original.mp3",
  url: "",
  sourceUrl: "",
  imageUrl: "",
};
const settings: Customization = { mode: "prefix", prefix: "[DJ Nome]", numbered: true };

describe("Sound export policies", () => {
  it("numbers the selected order 01, 02, 03", () => {
    expect([0, 1, 2].map((index) => outputName(track, settings, index))).toEqual([
      "01 - [DJ Nome] - Minha Música.mp3",
      "02 - [DJ Nome] - Minha Música.mp3",
      "03 - [DJ Nome] - Minha Música.mp3",
    ]);
  });
  it("keeps quick downloads byte-for-byte original without requiring a cover or prefix", async () => {
    const bytes = await readFile(new URL("./fixtures/sample.mp3", import.meta.url));
    const source = {
      ...track,
      file: { arrayBuffer: async () => new Uint8Array(bytes).buffer } as File,
    };
    const result = await prepareTrack(source, new AbortController().signal);
    expect(result.name).toBe("original.mp3");
    expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(new Uint8Array(bytes));
  });
  it("embeds a batch prefix and numbers the filename while keeping the source audio", async () => {
    const bytes = await readFile(new URL("./fixtures/sample.mp3", import.meta.url));
    const source = {
      ...track,
      file: { arrayBuffer: async () => new Uint8Array(bytes).buffer } as File,
    };
    const result = await prepareTrack(source, new AbortController().signal, settings, 2);
    const tags = await parseBuffer(new Uint8Array(await result.blob.arrayBuffer()), {
      mimeType: "audio/mpeg",
    });
    expect(result.name).toBe("03 - [DJ Nome] - Minha Música.mp3");
    expect(tags.common.title).toBe("[DJ Nome] - Minha Música");
  });
  it("does not number or rename a cover-only export", () => {
    expect(outputName(track, { ...settings, mode: "cover" }, 2)).toBe("original.mp3");
  });
  it("suggests ZIP only on mobile above 15 tracks", () => {
    expect(shouldSuggestZip(true, 15)).toBe(false);
    expect(shouldSuggestZip(true, 16)).toBe(true);
    expect(shouldSuggestZip(false, 20)).toBe(false);
  });
  it("prevents duplicate filenames from overwriting ZIP entries", () => {
    const used = new Set<string>();
    expect(uniqueName("som.mp3", used)).toBe("som.mp3");
    expect(uniqueName("som.mp3", used)).toBe("som (2).mp3");
    expect(uniqueName("SOM.mp3", used)).toBe("SOM (3).mp3");
  });
  it("imports multiple canonical YouTube links once per video", () => {
    expect(
      parseYoutubeLinks(
        "https://youtu.be/dQw4w9WgXcQ\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ https://youtube.com/shorts/jNQXAC9IVRw",
      ).links,
    ).toEqual([
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    ]);
  });
  it("rejects non-YouTube URLs and missing video identifiers", () => {
    expect(
      parseYoutubeLinks(
        "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ https://youtube.com/playlist?list=abc",
      ).invalid,
    ).toHaveLength(2);
  });
  it("reads numeric and timestamp durations", () => {
    expect(parseDuration("3:20")).toBe(200);
    expect(parseDuration("125.5")).toBe(125.5);
    expect(parseDuration("unknown")).toBeUndefined();
  });
});
