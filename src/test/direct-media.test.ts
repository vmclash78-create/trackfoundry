import { describe, expect, it, vi } from "vitest";
import { directMediaSchema, parseResolvedFile, requestClientDirectMedia, socialPlatform } from "@/lib/direct-media";
import { resolveDirectMedia } from "@/lib/direct-media.server";

const input = { url: "https://www.tiktok.com/@creator/video/123456789", format: "audio" as const };
describe("Independent social downloads", () => {
  it("detects only supported public video link shapes", () => {
    expect(socialPlatform(input.url)).toBe("TikTok");
    expect(socialPlatform("https://www.instagram.com/reel/abc_123/")).toBe("Instagram");
    expect(socialPlatform("https://youtu.be/abcdefghijk")).toBe("YouTube");
    expect(socialPlatform("https://vm.tiktok.com/abc123/")).toBe("TikTok");
  });
  it("rejects lookalike domains, credentials, private hosts and non-video pages", () => {
    for (const url of ["https://tiktok.com.evil.test/@a/video/123", "https://127.0.0.1/video", "https://user:pass@www.instagram.com/reel/abc/", "http://youtu.be/abcdefghijk", "https://www.instagram.com/accounts/login/", "https://youtube.com/"]) expect(directMediaSchema.safeParse({ ...input, url }).success).toBe(false);
  });
  it("requests a same-resolver MP3 tunnel directly from the browser", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      status: "tunnel",
      url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=123",
      filename: "Original.mp3",
    })));
    const file = await requestClientDirectMedia({ url: input.url, mode: "audio" }, fetcher);
    expect(file.filename).toBe("Original.mp3");
    expect(file.url).toContain("/tunnel?id=123");
    const request = fetcher.mock.calls[0]?.[1];
    expect(request?.method).toBe("POST");
    expect(JSON.parse(String(request?.body))).toMatchObject({ url: input.url, downloadMode: "audio", audioFormat: "mp3" });
  });
  it("requests the selected MP4 quality for browser-side resolution", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      status: "tunnel",
      url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=456",
      filename: "Original.mp4",
    })));
    const file = await requestClientDirectMedia({ url: input.url, mode: "video", videoQuality: "1080" }, fetcher);
    expect(file.filename).toBe("Original.mp4");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ downloadMode: "auto", videoQuality: "1080" });
  });
  it("rejects browser responses that point outside the configured resolver", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      status: "tunnel", url: "https://evil.test/tunnel?id=1", filename: "bad.mp3",
    })));
    await expect(requestClientDirectMedia({ url: input.url, mode: "audio" }, fetcher)).rejects.toThrow("Unsafe media URL");
  });
  it("rejects non-tunnel redirect and picker responses in the browser path", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      status: "redirect", url: "https://media.evil.test/file.mp3", filename: "file.mp3",
    })));
    await expect(requestClientDirectMedia({ url: input.url, mode: "audio" }, fetcher)).rejects.toThrow("Unsupported provider response");
  });
  it("reports missing provider instead of fabricating a download", async () => {
    const fetcher = vi.fn();
    const result = await resolveDirectMedia(input, {}, fetcher);
    expect(result.file).toBeNull();
    expect(result.error).toContain("autorizado");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("requests independent MP3 output with authorization only to the configured provider", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "tunnel", url: "https://resolver.example/tunnel?id=123", filename: "Original.mp3" })));
    const result = await resolveDirectMedia(input, { endpoint: "https://resolver.example/", key: "test-key" }, fetcher);
    expect(result.file?.filename).toBe("Original.mp3");
    const request = fetcher.mock.calls[0]?.[1];
    expect(request.headers.Authorization).toBe("Api-Key test-key");
    expect(JSON.parse(request.body)).toMatchObject({ url: input.url, downloadMode: "audio", audioFormat: "mp3", alwaysProxy: true });
    expect(JSON.stringify(result)).not.toContain("test-key");
  });
  it("requests MP4 without muting the video", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "tunnel", url: "https://resolver.example/tunnel?id=123", filename: "Original.mp4" })));
    expect((await resolveDirectMedia({ ...input, format: "video" }, { endpoint: "https://resolver.example/" }, fetcher)).file?.filename).toBe("Original.mp4");
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toMatchObject({ downloadMode: "auto", youtubeVideoContainer: "mp4" });
  });
  it("rejects external output URLs and mismatched extensions", () => {
    expect(() => parseResolvedFile({ status: "tunnel", url: "https://evil.test/tunnel", filename: "a.mp3" }, "https://resolver.example", "audio")).toThrow();
    expect(() => parseResolvedFile({ status: "tunnel", url: "https://resolver.example/tunnel", filename: "a.webm" }, "https://resolver.example", "video")).toThrow();
  });
  it("returns honest errors for authorization failures and unsupported picker results", async () => {
    const denied = await resolveDirectMedia(input, { endpoint: "https://resolver.example/" }, vi.fn().mockResolvedValue(new Response("", { status: 403 })));
    expect(denied.file).toBeNull(); expect(denied.error).toContain("autorizado");
    const picker = await resolveDirectMedia(input, { endpoint: "https://resolver.example/" }, vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "picker" }))));
    expect(picker.file).toBeNull(); expect(picker.error).toContain("não mudou");
  });
});
