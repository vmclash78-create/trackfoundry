// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applicationOptions, prepareMp3 } from "@/lib/tagger";
import { readFile } from "node:fs/promises";
import { parseBuffer } from "music-metadata";
import { ID3Writer } from "browser-id3-writer";

describe("Download application modes", () => {
  it("applies only the prefix in name mode", () => {
    expect(applicationOptions("prefix", "Prévia", "Som")).toEqual({
      applyName: true,
      applyCover: false,
      title: "Prévia - Som",
    });
  });
  it("applies only the picture in cover mode", () => {
    expect(applicationOptions("cover", "Prévia", "Som")).toEqual({
      applyName: false,
      applyCover: true,
      title: "Som",
    });
  });
  it("applies both the prefix and picture in combined mode", () => {
    expect(applicationOptions("both", "Prévia", "Som")).toEqual({
      applyName: true,
      applyCover: true,
      title: "Prévia - Som",
    });
  });
  const picture = (suffix: number) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, suffix]);
  async function original() {
    const bytes = await readFile(new URL("./fixtures/sample.mp3", import.meta.url));
    const writer = new ID3Writer(new Uint8Array(bytes).buffer);
    writer.setFrame("TIT2", "Original");
    writer.setFrame("TPE1", ["Artista original"]);
    writer.setFrame("TALB", "Álbum original");
    writer.setFrame("APIC", { type: 3, data: picture(1).buffer, description: "Capa" });
    writer.addTag();
    return writer.getBlob().arrayBuffer();
  }
  const options = {
    prefix: "Prévia",
    title: "Som",
    artist: "",
    album: "",
    originalName: "original.mp3",
  };
  it("keeps the embedded cover when changing the name only", async () => {
    const result = await prepareMp3(await original(), {
      ...options,
      mode: "prefix",
      cover: picture(2).buffer,
    });
    const tags = await parseBuffer(new Uint8Array(await result.blob.arrayBuffer()), {
      mimeType: "audio/mpeg",
    });
    expect(result.name).toBe("Prévia - Som.mp3");
    expect(tags.common.title).toBe("Prévia - Som");
    expect(tags.common.picture?.[0]?.data).toEqual(picture(1));
  });
  it("keeps the original file name and title when applying only the cover", async () => {
    const result = await prepareMp3(await original(), {
      ...options,
      mode: "cover",
      cover: picture(2).buffer,
    });
    const tags = await parseBuffer(new Uint8Array(await result.blob.arrayBuffer()), {
      mimeType: "audio/mpeg",
    });
    expect(result.name).toBe("original.mp3");
    expect(tags.common.title).toBe("Original");
    expect(tags.common.artist).toBe("Artista original");
    expect(tags.common.album).toBe("Álbum original");
    expect(tags.common.picture?.[0]?.data).toEqual(picture(2));
  });
  it("embeds the new name and new cover together", async () => {
    const result = await prepareMp3(await original(), {
      ...options,
      mode: "both",
      cover: picture(2).buffer,
    });
    const tags = await parseBuffer(new Uint8Array(await result.blob.arrayBuffer()), {
      mimeType: "audio/mpeg",
    });
    expect(result.name).toBe("Prévia - Som.mp3");
    expect(tags.common.title).toBe("Prévia - Som");
    expect(tags.common.picture?.[0]?.data).toEqual(picture(2));
  });
  it("requires a cover only for modes that apply a cover", async () => {
    await expect(prepareMp3(await original(), { ...options, mode: "cover" })).rejects.toThrow(
      "Envie uma foto/capa",
    );
    await expect(prepareMp3(await original(), { ...options, mode: "both" })).rejects.toThrow(
      "Envie uma foto/capa",
    );
    await expect(
      prepareMp3(await original(), { ...options, mode: "prefix" }),
    ).resolves.toMatchObject({ name: "Prévia - Som.mp3" });
  });
});
