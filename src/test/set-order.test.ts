import { describe, expect, it } from "vitest";
import { reorderSet, setBriefSchema, validateSetOrder } from "@/lib/set-order";
import { outputName } from "@/lib/downloads";
import type { MusicTrack } from "@/lib/music-search";

const tracks: MusicTrack[] = ["Reggae leve", "Remix animado"].map((title, index) => ({ id: String(index), title, artist: "", album: "", fileName: `${title}.mp3`, url: "", sourceUrl: "", imageUrl: "" }));
describe("DJ repertoire ordering", () => {
  it("keeps every selected track exactly once, including original objects", () => {
    const ordered = reorderSet(tracks, ["1", "0"]);
    expect(ordered).toEqual([tracks[1], tracks[0]]);
    expect(ordered[0]).toBe(tracks[1]);
  });
  it("rejects suggestions that drop or invent music", () => {
    expect(() => validateSetOrder(["0", "1"], ["0"])).toThrow();
    expect(() => validateSetOrder(["0", "1"], ["0", "other"])).toThrow();
  });
  it("rejects duplicate music", () => { expect(() => validateSetOrder(["0", "1"], ["0", "0"])).toThrow(); });
  it("rejects applying a suggestion after the selected list changed", () => { expect(() => reorderSet(tracks.slice(0, 1), ["1", "0"])).toThrow(); });
  it("updates sequential pen drive numbering to match the applied order", () => {
    const names = reorderSet(tracks, ["1", "0"]).map((track, index) => outputName(track, { mode: "prefix", prefix: "DJ", numbered: true }, index));
    expect(names).toEqual(["01 - DJ - Remix animado.mp3", "02 - DJ - Reggae leve.mp3"]);
  });
  it("sends titles and durations without files or audio URLs", () => {
    const data = setBriefSchema.parse({ mood: "Sunset", notes: "", tracks: tracks.map((track) => ({ ...track, duration: 180 })) });
    expect(data.tracks[0]).toEqual({ id: "0", title: "Reggae leve", duration: 180 });
  });
});