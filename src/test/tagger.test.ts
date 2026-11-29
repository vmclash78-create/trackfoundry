import { describe, it, expect } from "vitest";
import { buildFileName } from "@/lib/tagger";
describe("buildFileName", () => {
  it("adds prefix before title", () => {
    expect(buildFileName("Prévia", "Minha Música", "320")).toBe("Prévia - Minha Música (320kbps).mp3");
  });
  it("works without prefix", () => {
    expect(buildFileName("", "Som", "")).toBe("Som.mp3");
  });
});
