import { describe, expect, it, vi } from "vitest";
import {
  directMediaSchema,
  inferFormatForUrl,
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

  it("defaults legacy Instagram /p/ links to video instead of silently choosing the cover", () => {
    expect(inferFormatForUrl("https://www.instagram.com/p/AbCdEf123/", "Instagram")).toBe("video");
    expect(inferFormatForUrl("https://www.instagram.com/reel/AbCdEf123/", "Instagram")).toBe("video");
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

  it("uses Nitro global environment for Instagram share and Story resolution when workerEnv is undefined", async () => {
    const runtime = globalThis as typeof globalThis & { __env__?: unknown };
    const previous = runtime.__env__;
    runtime.__env__ = {
      INSTAGRAM_STORY_API_URL: "https://stories.example.com",
      INSTAGRAM_STORY_API_KEY: "test-story-key",
    };

    try {
      const shareResponse = new Response(JSON.stringify({
        ok: true,
        url: "https://www.instagram.com/stories/public_user/123456789/",
      }), { status: 200 });
      const storyResponse = new Response(JSON.stringify({
        ok: true,
        items: [{
          id: "123456789",
          type: "video",
          url: "https://scontent.cdninstagram.com/story.mp4",
        }],
      }), { status: 200 });
      const fetcher = vi.fn()
        .mockResolvedValueOnce(shareResponse)
        .mockResolvedValueOnce(storyResponse);

      const { resolveInstagramShareLinkDetailed, resolveInstagramStories } =
        await import("@/lib/instagram-stories.server");
      const share = await resolveInstagramShareLinkDetailed(
        "https://www.instagram.com/share/AbCdEf123",
        fetcher,
      );
      expect(share.url).toBe("https://www.instagram.com/stories/public_user/123456789/");

      const stories = await resolveInstagramStories(
        "https://www.instagram.com/stories/public_user/123456789/",
        fetcher,
      );
      expect(stories.items).toHaveLength(1);
      expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
        "X-API-Key": "test-story-key",
      });
      expect(fetcher.mock.calls[1]?.[1]?.headers).toMatchObject({
        "X-API-Key": "test-story-key",
      });
    } finally {
      if (previous === undefined) delete runtime.__env__;
      else runtime.__env__ = previous;
    }
  });

  it("uses Nitro global environment in the website direct-media path without workerEnv", async () => {
    const runtime = globalThis as typeof globalThis & { __env__?: unknown };
    const previous = runtime.__env__;
    runtime.__env__ = {
      INSTAGRAM_STORY_API_URL: "https://stories.example.com",
      INSTAGRAM_STORY_API_KEY: "test-story-key",
    };

    try {
      const redirectResponse = new Response("<html></html>", { status: 200 });
      Object.defineProperty(redirectResponse, "url", {
        value: "https://www.instagram.com/share/AbCdEf123",
      });
      const fetcher = vi.fn()
        .mockResolvedValueOnce(redirectResponse)
        .mockResolvedValueOnce(new Response(JSON.stringify({
          ok: true,
          url: "https://www.instagram.com/stories/public_user/123456789/",
        }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({
          ok: true,
          items: [{
            id: "123456789",
            type: "video",
            url: "https://scontent.cdninstagram.com/story.mp4",
          }],
        }), { status: 200 }));

      const result = await resolveDirectMedia(
        { url: "https://www.instagram.com/share/AbCdEf123", format: "video" },
        {},
        fetcher,
      );
      expect(result.file?.filename).toBe("instagram_story_public_user_123456789.mp4");
      expect(fetcher).toHaveBeenCalledTimes(3);
      expect(fetcher.mock.calls[1]?.[1]?.headers).toMatchObject({
        "X-API-Key": "test-story-key",
      });
      expect(fetcher.mock.calls[2]?.[1]?.headers).toMatchObject({
        "X-API-Key": "test-story-key",
      });
    } finally {
      if (previous === undefined) delete runtime.__env__;
      else runtime.__env__ = previous;
    }
  });

  it("filters mixed Cobalt picker results to the requested media type", () => {
    const picker = [
      { type: "video", url: "https://cdn.example/clip.mp4" },
      { type: "photo", url: "https://cdn.example/cover.jpg" },
      { type: "audio", url: "https://cdn.example/sound.mp3" },
    ];

    const videos = normalizeCobaltPickerItems(picker, "video");
    expect(videos.map((item) => item.kind)).toEqual(["video"]);
    expect(videos[0]?.filename).toMatch(/\.mp4$/i);

    const photos = normalizeCobaltPickerItems(picker, "photo");
    expect(photos.map((item) => item.kind)).toEqual(["photo"]);
    expect(photos[0]?.filename).toMatch(/\.jpg$/i);

    const audio = normalizeCobaltPickerItems(picker, "audio");
    expect(audio.map((item) => item.kind)).toEqual(["audio"]);
    expect(audio[0]?.filename).toMatch(/\.mp3$/i);

    expect(normalizeCobaltPickerItems(picker.slice(0, 2), "audio")).toEqual([]);
  });

  it("never treats a cover image URL as a video even when picker metadata says video", () => {
    const mislabeled = [{ type: "video", url: "https://cdn.example/cover.jpg", thumb: "https://cdn.example/cover.jpg" }];
    expect(normalizeCobaltPickerItems(mislabeled, "video")).toEqual([]);
    expect(normalizeCobaltPickerItems(mislabeled, "photo").map((item) => item.kind)).toEqual(["photo"]);
    expect(() => parseResolvedFile(
      { status: "tunnel", url: "https://resolver.example/tunnel?id=cover", filename: "cover.jpg" },
      "https://resolver.example",
      "video",
    )).toThrow();
  });

  it("keeps resolver redirects and picker files HTTPS-only", () => {
    expect(normalizeCobaltPickerItems([{ type: "photo", url: "https://cdn.example/photo.jpg" }, { type: "photo", url: "http://bad.example/file.jpg" }], "photo")).toHaveLength(1);
    expect(isProxyableMediaCdn("https://i.pinimg.com/originals/one.jpg")).toBe(true);
    expect(isProxyableMediaCdn("https://evil.test/one.jpg")).toBe(false);
    expect(sanitizeDirectMediaUrl("https://www.instagram.com/reel/abc/?igsh=x&utm_source=y")).toBe("https://www.instagram.com/reel/abc/");
  });
});
