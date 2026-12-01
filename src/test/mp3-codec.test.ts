// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseBuffer } from "music-metadata";
import { encodePcm } from "@/lib/mp3-codec";

describe("Actual browser MP3 encoding", () => {
  it("encodes PCM into genuine 192 kbps MPEG Layer 3, not renamed AAC/Opus", async () => {
    const pcm = Int16Array.from({ length: 44100 }, (_, i) =>
      Math.round(Math.sin((i * 2 * Math.PI * 440) / 44100) * 16000),
    );
    const bytes = encodePcm([pcm, pcm], 44100);
    const metadata = await parseBuffer(bytes, { mimeType: "audio/mpeg" }, { duration: true });
    expect(metadata.format.container).toBe("MPEG");
    expect(metadata.format.codec).toContain("Layer 3");
    expect(metadata.format.bitrate).toBe(192000);
    expect(metadata.format.numberOfChannels).toBe(2);
    expect(metadata.format.duration).toBeGreaterThan(0.9);
    expect(metadata.format.duration).toBeLessThan(1.2);
  });
});
