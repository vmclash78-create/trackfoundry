import { describe, expect, it, vi } from "vitest";
import {
  directMediaSchema,
  isProxyableMediaCdn,
  normalizeCobaltPickerItems,
  parseResolvedFile,
  sanitizeDirectMediaUrl,
  socialPlatform,
} from "@/lib/direct-media";
import { resolveDirectMedia } from "@/lib/direct-media.server";
import { getMediaResolverConfig, getMediaResolverStatus } from "@/lib/media-resolver-config.server";

describe("direct media resolver", () => {
  it("accepts only known public media URLs", () => {
    expect(socialPlatform("https://www.instagram.com/reel/abc_123/")).toBe("Instagram");
    expect(socialPlatform("https://127.0.0.1/private")).toBeNull();
    expect(socialPlatform("https://user:pass@www.instagram.com/reel/abc/")).toBeNull();
    expect(directMediaSchema.safeParse({ url: "https://evil.test/file", format: "video" }).success).toBe(false);
  });

  it("recognizes Instagram Story profile and individual Story URLs", () => {
    expect(socialPlatform("https://www.instagram.com/stories/public_user/")).toBe("Instagram");
    expect(socialPlatform("https://www.instagram.com/stories/public_user/123456789/")).toBe("Instagram");
    expect(socialPlatform("https://www.instagram.com/stories/highlights/123456789/")).toBe("Instagram");
  });

  it("uses MEDIA_RESOLVER_URL before the legacy DIRECT_RESOLVER_URL and rejects unsafe configuration", () => {
    expect(getMediaResolverConfig({ MEDIA_RESOLVER_URL: "https://media.example/", DIRECT_RESOLVER_URL: "https://legacy.example/" })).toMatchObject({ endpoint: "https://media.example/", source: "MEDIA_RESOLVER_URL" });
    expect(getMediaResolverConfig({ MEDIA_RESOLVER_URL: "http://media.example/" }).source).toBe("BUILT_IN_COBALT");
    expect(getMediaResolverConfig({ DIRECT_RESOLVER_URL: "https://legacy.example/?key=leak" }).source).toBe("BUILT_IN_COBALT");
  });

  it("passes the resolver credential server-side and requests proxied output", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "tunnel", url: "https://resolver.example/tunnel?id=1", filename: "audio.mp3" })));
    const result = await resolveDirectMedia({ url: "https://soundcloud.com/artist/track", format: "audio" }, { endpoint: "https://resolver.example/", key: "secret" }, fetcher);
    expect(result.file).toEqual({ url: "https://resolver.example/tunnel?id=1", filename: "audio.mp3" });
    expect(fetcher.mock.calls[0]?.[1]?.redirect).toBe("follow");
    expect(fetcher.mock.calls[0]?.[1]?.headers.Authorization).toBe("Api-Key secret");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ alwaysProxy: true, downloadMode: "audio", audioFormat: "mp3" });
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("fails closed for missing, unavailable and malformed resolver results", async () => {
    await expect(resolveDirectMedia({ url: "https://www.instagram.com/reel/abc_123/", format: "video" }, {}, vi.fn())).resolves.toMatchObject({ file: null });
    expect(() => parseResolvedFile({ status: "tunnel", url: "https://evil.test/tunnel", filename: "clip.mp4" }, "https://resolver.example", "video")).toThrow();
    const status = await getMediaResolverStatus(vi.fn().mockRejectedValue(new Error("timeout")), { endpoint: "https://resolver.example/", source: "MEDIA_RESOLVER_URL" });
    expect(status).toEqual({ configured: true, reachable: false, source: "MEDIA_RESOLVER_URL" });
  });

  it("keeps resolver redirects and picker files HTTPS-only", () => {
    expect(normalizeCobaltPickerItems([{ type: "photo", url: "https://cdn.example/photo.jpg" }, { type: "photo", url: "http://bad.example/file.jpg" }], "photo")).toHaveLength(1);
    expect(isProxyableMediaCdn("https://i.pinimg.com/originals/one.jpg")).toBe(true);
    expect(isProxyableMediaCdn("https://evil.test/one.jpg")).toBe(false);
    expect(sanitizeDirectMediaUrl("https://www.instagram.com/reel/abc/?igsh=x&utm_source=y")).toBe("https://www.instagram.com/reel/abc/");
  });
});
