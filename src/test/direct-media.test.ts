import { describe, expect, it, vi } from "vitest";
import {
  DIRECT_RESOLVER_DEFAULT_URL,
  directMediaSchema,
  inferFormatForUrl,
  isProxyableMediaCdn,
  isTunnelMediaUrl,
  parseResolvedFile,
  PLATFORM_CAPABILITIES,
  requestClientDirectMedia,
  requestClientDirectMediaBundle,
  sanitizeDirectMediaUrl,
  socialPlatform,
} from "@/lib/direct-media";
import { resolveDirectMedia } from "@/lib/direct-media.server";
import { fetchMediaPreview } from "@/lib/media-preview.server";

const input = { url: "https://www.tiktok.com/@creator/video/123456789", format: "audio" as const };
describe("Independent social downloads", () => {
  it("detects only supported public video link shapes", () => {
    expect(socialPlatform(input.url)).toBe("TikTok");
    expect(socialPlatform("https://www.instagram.com/reel/abc_123/")).toBe("Instagram");
    expect(socialPlatform("https://www.instagram.com/share/F0_ni75l3")).toBe("Instagram");
    expect(socialPlatform("https://youtu.be/abcdefghijk")).toBe("YouTube");
    expect(socialPlatform("https://vm.tiktok.com/abc123/")).toBe("TikTok");
    expect(socialPlatform("https://x.com/usuario/status/184000111222333444")).toBe("Twitter/X");
    expect(socialPlatform("https://twitter.com/i/status/184000111222333444/video/1")).toBe(
      "Twitter/X",
    );
    expect(socialPlatform("https://www.pinterest.com/pin/123456789/")).toBe("Pinterest");
    expect(socialPlatform("https://br.pinterest.com/pin/987654321/")).toBe("Pinterest");
    expect(socialPlatform("https://pin.it/abc123XYZ")).toBe("Pinterest");
    expect(socialPlatform("https://www.reddit.com/r/brasil/comments/1abc2de/video_teste/")).toBe(
      "Reddit",
    );
    expect(socialPlatform("https://v.redd.it/xyz987654")).toBe("Reddit");
    expect(socialPlatform("https://soundcloud.com/artista-teste/faixa-teste")).toBe("SoundCloud");
    expect(socialPlatform("https://on.soundcloud.com/AbCd123")).toBe("SoundCloud");
    expect(socialPlatform("https://www.facebook.com/watch/?v=1234567890")).toBe("Facebook");
    expect(socialPlatform("https://www.facebook.com/reel/9876543210")).toBe("Facebook");
    expect(socialPlatform("https://fb.watch/abcd1234/")).toBe("Facebook");
    expect(socialPlatform("https://www.twitch.tv/videos/123456789")).toBe("Twitch");
    expect(socialPlatform("https://clips.twitch.tv/ClipLegal123")).toBe("Twitch");
    expect(socialPlatform("https://www.twitch.tv/streamer/clip/ClipLegal123")).toBe("Twitch");
    expect(socialPlatform("https://vimeo.com/123456789")).toBe("Vimeo");
    expect(socialPlatform("https://player.vimeo.com/video/123456789")).toBe("Vimeo");
  });
  it("rejects lookalike domains, credentials, private hosts and non-video pages", () => {
    for (const url of [
      "https://tiktok.com.evil.test/@a/video/123",
      "https://x.com.evil.test/user/status/123",
      "https://soundcloud.com.evil.test/artist/track",
      "https://127.0.0.1/video",
      "https://user:pass@www.instagram.com/reel/abc/",
      "http://youtu.be/abcdefghijk",
      "https://www.instagram.com/accounts/login/",
      "https://youtube.com/",
      "https://x.com/usuario",
      "https://www.pinterest.com/ideas/",
      "https://www.reddit.com/r/videos/",
      "https://soundcloud.com/discover",
      "https://www.facebook.com/",
      "https://www.twitch.tv/directory",
      "https://vimeo.com/",
    ])
      expect(directMediaSchema.safeParse({ ...input, url }).success).toBe(false);
  });
  it("reports missing provider instead of fabricating a download", async () => {
    const fetcher = vi.fn();
    const result = await resolveDirectMedia(input, {}, fetcher);
    expect(result.file).toBeNull();
    expect(result.error).toContain("autorizado");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("requests independent MP3 output with authorization only to the configured provider", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://resolver.example/tunnel?id=123",
          filename: "Original.mp3",
        }),
      ),
    );
    const result = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/", key: "test-key" },
      fetcher,
    );
    expect(result.file?.filename).toBe("Original.mp3");
    const request = fetcher.mock.calls[0]?.[1];
    expect(request.headers.Authorization).toBe("Api-Key test-key");
    expect(JSON.parse(request.body)).toMatchObject({
      url: input.url,
      downloadMode: "audio",
      audioFormat: "mp3",
      alwaysProxy: true,
    });
    expect(JSON.stringify(result)).not.toContain("test-key");
  });
  it("requests MP4 without muting the video", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://resolver.example/tunnel?id=123",
          filename: "Original.mp4",
        }),
      ),
    );
    expect(
      (
        await resolveDirectMedia(
          { ...input, format: "video" },
          { endpoint: "https://resolver.example/" },
          fetcher,
        )
      ).file?.filename,
    ).toBe("Original.mp4");
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toMatchObject({
      downloadMode: "auto",
      youtubeVideoContainer: "mp4",
    });
  });
  it("rejects external output URLs and mismatched extensions", () => {
    expect(() =>
      parseResolvedFile(
        { status: "tunnel", url: "https://evil.test/tunnel", filename: "a.mp3" },
        "https://resolver.example",
        "audio",
      ),
    ).toThrow();
    expect(() =>
      parseResolvedFile(
        { status: "tunnel", url: "https://resolver.example/tunnel", filename: "a.webm" },
        "https://resolver.example",
        "video",
      ),
    ).toThrow();
  });
  it("returns honest errors for authorization failures and unsupported picker results", async () => {
    const denied = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/" },
      vi.fn().mockResolvedValue(new Response("", { status: 403 })),
    );
    expect(denied.file).toBeNull();
    expect(denied.error).toContain("autorizado");
    const picker = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/" },
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "picker" }))),
    );
    expect(picker.file).toBeNull();
    expect(picker.error).toContain("não mudou");
  });
  it("sanitizes tracking parameters while preserving essential query params", () => {
    expect(
      sanitizeDirectMediaUrl(
        " https://www.instagram.com/reel/abc_123/?igsh=xyz&utm_source=ig_web_copy_link ",
      ),
    ).toBe("https://www.instagram.com/reel/abc_123/");
    expect(
      sanitizeDirectMediaUrl(
        "https://www.tiktok.com/@br_viral_shop/video/7700982616572415252?is_from_webapp=1&sender_device=pc",
      ),
    ).toBe("https://www.tiktok.com/@br_viral_shop/video/7700982616572415252");
    expect(
      sanitizeDirectMediaUrl(
        "https://www.youtube.com/watch?v=abcdefghijk&utm_medium=social&fbclid=123",
      ),
    ).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  });
  it("resolves direct media directly from client for tunnel, redirect, stream and picker", async () => {
    const tunnelFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=1",
          filename: "reel.mp4",
        }),
      ),
    );
    const tunnelResult = await requestClientDirectMedia(
      { url: "https://www.instagram.com/reel/abc_123/?igsh=123", mode: "video" },
      tunnelFetch,
    );
    expect(tunnelResult).toEqual({
      url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=1",
      filename: "reel.mp4",
    });
    expect(tunnelFetch).toHaveBeenCalledWith(
      DIRECT_RESOLVER_DEFAULT_URL,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          url: "https://www.instagram.com/reel/abc_123/",
          videoQuality: "720",
          downloadMode: "auto",
        }),
      }),
    );

    const redirectFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "redirect",
          url: "https://cdn.example.com/audio.mp3",
          filename: "track.mp3",
        }),
      ),
    );
    const redirectResult = await requestClientDirectMedia(
      { url: "https://www.tiktok.com/@creator/video/123456789?utm_source=copy", mode: "audio" },
      redirectFetch,
    );
    expect(redirectResult).toEqual({
      url: "https://cdn.example.com/audio.mp3",
      filename: "track.mp3",
    });
    expect(JSON.parse(String(redirectFetch.mock.calls[0]?.[1]?.body))).toEqual({
      url: "https://www.tiktok.com/@creator/video/123456789",
      downloadMode: "audio",
      audioFormat: "mp3",
    });

    const pickerFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [{ url: "https://cdn.example.com/slide1.mp4" }],
        }),
      ),
    );
    const pickerResult = await requestClientDirectMedia(
      { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
      pickerFetch,
    );
    expect(pickerResult.url).toBe("https://cdn.example.com/slide1.mp4");
    expect(pickerResult.filename).toMatch(/^media_\d+\.mp4$/);
  });
  it("forces the selected mode to determine media kind and filename extension", async () => {
    for (const mode of ["photo", "audio", "video"] as const) {
      const fetcher = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({
          status: "tunnel",
          url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=mode",
          filename: "provider-output.jpg",
        })),
      );
      const result = await requestClientDirectMediaBundle(
        { url: "https://www.instagram.com/reel/abc_123/", mode },
        fetcher,
      );
      const expected = mode === "photo" ? "photo" : mode;
      const extension = mode === "photo" ? "jpg" : mode === "audio" ? "mp3" : "mp4";
      expect(result.kind).toBe(expected);
      expect(result.filename).toMatch(new RegExp(String.raw`\\.${extension}import { describe, expect, it, vi } from "vitest";
import {
  DIRECT_RESOLVER_DEFAULT_URL,
  directMediaSchema,
  inferFormatForUrl,
  isProxyableMediaCdn,
  isTunnelMediaUrl,
  parseResolvedFile,
  PLATFORM_CAPABILITIES,
  requestClientDirectMedia,
  requestClientDirectMediaBundle,
  sanitizeDirectMediaUrl,
  socialPlatform,
} from "@/lib/direct-media";
import { resolveDirectMedia } from "@/lib/direct-media.server";
import { fetchMediaPreview } from "@/lib/media-preview.server";

const input = { url: "https://www.tiktok.com/@creator/video/123456789", format: "audio" as const };
describe("Independent social downloads", () => {
  it("detects only supported public video link shapes", () => {
    expect(socialPlatform(input.url)).toBe("TikTok");
    expect(socialPlatform("https://www.instagram.com/reel/abc_123/")).toBe("Instagram");
    expect(socialPlatform("https://www.instagram.com/share/F0_ni75l3")).toBe("Instagram");
    expect(socialPlatform("https://youtu.be/abcdefghijk")).toBe("YouTube");
    expect(socialPlatform("https://vm.tiktok.com/abc123/")).toBe("TikTok");
    expect(socialPlatform("https://x.com/usuario/status/184000111222333444")).toBe("Twitter/X");
    expect(socialPlatform("https://twitter.com/i/status/184000111222333444/video/1")).toBe(
      "Twitter/X",
    );
    expect(socialPlatform("https://www.pinterest.com/pin/123456789/")).toBe("Pinterest");
    expect(socialPlatform("https://br.pinterest.com/pin/987654321/")).toBe("Pinterest");
    expect(socialPlatform("https://pin.it/abc123XYZ")).toBe("Pinterest");
    expect(socialPlatform("https://www.reddit.com/r/brasil/comments/1abc2de/video_teste/")).toBe(
      "Reddit",
    );
    expect(socialPlatform("https://v.redd.it/xyz987654")).toBe("Reddit");
    expect(socialPlatform("https://soundcloud.com/artista-teste/faixa-teste")).toBe("SoundCloud");
    expect(socialPlatform("https://on.soundcloud.com/AbCd123")).toBe("SoundCloud");
    expect(socialPlatform("https://www.facebook.com/watch/?v=1234567890")).toBe("Facebook");
    expect(socialPlatform("https://www.facebook.com/reel/9876543210")).toBe("Facebook");
    expect(socialPlatform("https://fb.watch/abcd1234/")).toBe("Facebook");
    expect(socialPlatform("https://www.twitch.tv/videos/123456789")).toBe("Twitch");
    expect(socialPlatform("https://clips.twitch.tv/ClipLegal123")).toBe("Twitch");
    expect(socialPlatform("https://www.twitch.tv/streamer/clip/ClipLegal123")).toBe("Twitch");
    expect(socialPlatform("https://vimeo.com/123456789")).toBe("Vimeo");
    expect(socialPlatform("https://player.vimeo.com/video/123456789")).toBe("Vimeo");
  });
  it("rejects lookalike domains, credentials, private hosts and non-video pages", () => {
    for (const url of [
      "https://tiktok.com.evil.test/@a/video/123",
      "https://x.com.evil.test/user/status/123",
      "https://soundcloud.com.evil.test/artist/track",
      "https://127.0.0.1/video",
      "https://user:pass@www.instagram.com/reel/abc/",
      "http://youtu.be/abcdefghijk",
      "https://www.instagram.com/accounts/login/",
      "https://youtube.com/",
      "https://x.com/usuario",
      "https://www.pinterest.com/ideas/",
      "https://www.reddit.com/r/videos/",
      "https://soundcloud.com/discover",
      "https://www.facebook.com/",
      "https://www.twitch.tv/directory",
      "https://vimeo.com/",
    ])
      expect(directMediaSchema.safeParse({ ...input, url }).success).toBe(false);
  });
  it("reports missing provider instead of fabricating a download", async () => {
    const fetcher = vi.fn();
    const result = await resolveDirectMedia(input, {}, fetcher);
    expect(result.file).toBeNull();
    expect(result.error).toContain("autorizado");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("requests independent MP3 output with authorization only to the configured provider", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://resolver.example/tunnel?id=123",
          filename: "Original.mp3",
        }),
      ),
    );
    const result = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/", key: "test-key" },
      fetcher,
    );
    expect(result.file?.filename).toBe("Original.mp3");
    const request = fetcher.mock.calls[0]?.[1];
    expect(request.headers.Authorization).toBe("Api-Key test-key");
    expect(JSON.parse(request.body)).toMatchObject({
      url: input.url,
      downloadMode: "audio",
      audioFormat: "mp3",
      alwaysProxy: true,
    });
    expect(JSON.stringify(result)).not.toContain("test-key");
  });
  it("requests MP4 without muting the video", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://resolver.example/tunnel?id=123",
          filename: "Original.mp4",
        }),
      ),
    );
    expect(
      (
        await resolveDirectMedia(
          { ...input, format: "video" },
          { endpoint: "https://resolver.example/" },
          fetcher,
        )
      ).file?.filename,
    ).toBe("Original.mp4");
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toMatchObject({
      downloadMode: "auto",
      youtubeVideoContainer: "mp4",
    });
  });
  it("rejects external output URLs and mismatched extensions", () => {
    expect(() =>
      parseResolvedFile(
        { status: "tunnel", url: "https://evil.test/tunnel", filename: "a.mp3" },
        "https://resolver.example",
        "audio",
      ),
    ).toThrow();
    expect(() =>
      parseResolvedFile(
        { status: "tunnel", url: "https://resolver.example/tunnel", filename: "a.webm" },
        "https://resolver.example",
        "video",
      ),
    ).toThrow();
  });
  it("returns honest errors for authorization failures and unsupported picker results", async () => {
    const denied = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/" },
      vi.fn().mockResolvedValue(new Response("", { status: 403 })),
    );
    expect(denied.file).toBeNull();
    expect(denied.error).toContain("autorizado");
    const picker = await resolveDirectMedia(
      input,
      { endpoint: "https://resolver.example/" },
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "picker" }))),
    );
    expect(picker.file).toBeNull();
    expect(picker.error).toContain("não mudou");
  });
  it("sanitizes tracking parameters while preserving essential query params", () => {
    expect(
      sanitizeDirectMediaUrl(
        " https://www.instagram.com/reel/abc_123/?igsh=xyz&utm_source=ig_web_copy_link ",
      ),
    ).toBe("https://www.instagram.com/reel/abc_123/");
    expect(
      sanitizeDirectMediaUrl(
        "https://www.tiktok.com/@br_viral_shop/video/7700982616572415252?is_from_webapp=1&sender_device=pc",
      ),
    ).toBe("https://www.tiktok.com/@br_viral_shop/video/7700982616572415252");
    expect(
      sanitizeDirectMediaUrl(
        "https://www.youtube.com/watch?v=abcdefghijk&utm_medium=social&fbclid=123",
      ),
    ).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  });
  it("resolves direct media directly from client for tunnel, redirect, stream and picker", async () => {
    const tunnelFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "tunnel",
          url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=1",
          filename: "reel.mp4",
        }),
      ),
    );
    const tunnelResult = await requestClientDirectMedia(
      { url: "https://www.instagram.com/reel/abc_123/?igsh=123", mode: "video" },
      tunnelFetch,
    );
    expect(tunnelResult).toEqual({
      url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=1",
      filename: "reel.mp4",
    });
    expect(tunnelFetch).toHaveBeenCalledWith(
      DIRECT_RESOLVER_DEFAULT_URL,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          url: "https://www.instagram.com/reel/abc_123/",
          videoQuality: "720",
          downloadMode: "auto",
        }),
      }),
    );

    const redirectFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "redirect",
          url: "https://cdn.example.com/audio.mp3",
          filename: "track.mp3",
        }),
      ),
    );
    const redirectResult = await requestClientDirectMedia(
      { url: "https://www.tiktok.com/@creator/video/123456789?utm_source=copy", mode: "audio" },
      redirectFetch,
    );
    expect(redirectResult).toEqual({
      url: "https://cdn.example.com/audio.mp3",
      filename: "track.mp3",
    });
    expect(JSON.parse(String(redirectFetch.mock.calls[0]?.[1]?.body))).toEqual({
      url: "https://www.tiktok.com/@creator/video/123456789",
      downloadMode: "audio",
      audioFormat: "mp3",
    });

    const pickerFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [{ url: "https://cdn.example.com/slide1.mp4" }],
        }),
      ),
    );
    const pickerResult = await requestClientDirectMedia(
      { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
      pickerFetch,
    );
    expect(pickerResult.url).toBe("https://cdn.example.com/slide1.mp4");
    expect(pickerResult.filename).toMatch(/^media_\d+\.mp4$/);
  });
));
      expect(result.items[0]?.kind).toBe(expected);
    }
  });
  it("throws descriptive errors for invalid or failed client resolver responses", async () => {
    await expect(
      requestClientDirectMedia(
        { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
        vi
          .fn()
          .mockResolvedValue(
            new Response(JSON.stringify({ text: "Rate limited" }), { status: 429 }),
          ),
      ),
    ).rejects.toThrow("Rate limited");

    await expect(
      requestClientDirectMedia(
        { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
        vi
          .fn()
          .mockResolvedValue(
            new Response(JSON.stringify({ status: "redirect", url: "javascript:alert(1)" })),
          ),
      ),
    ).rejects.toThrow("URL de mídia inválida");
  });
  it("extracts Instagram preview thumbnail, author and caption from embed HTML", async () => {
    expect(isTunnelMediaUrl("https://trackfoundry-cobalt.onrender.com/tunnel?id=1")).toBe(true);
    expect(isTunnelMediaUrl("https://scontent.cdninstagram.com/video.mp4")).toBe(false);

    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        `<img class="EmbeddedMediaImage" src="https://cdn.instagram.com/thumb.jpg?a=1&amp;b=2" />
         <span class="UsernameText">canal_teste</span>
         <div class="Caption"><a class="CaptionUsername">canal_teste</a> Título do vídeo de teste</div>`,
        { status: 200 },
      ),
    );
    const preview = await fetchMediaPreview(
      "https://www.instagram.com/reel/DgurgfKO7I0/?utm_source=ig_web_copy_link&igsh=abc",
      fetcher,
    );
    expect(fetcher).toHaveBeenCalledWith(
      "https://www.instagram.com/reel/DgurgfKO7I0/embed/captioned/",
      expect.any(Object),
    );
    expect(preview).toEqual({
      platform: "Instagram",
      title: "Título do vídeo de teste",
      author: "canal_teste",
      thumbnail: "https://cdn.instagram.com/thumb.jpg?a=1&b=2",
    });
  });
  it("falls back to TikTok page hydration metadata when oEmbed omits thumbnail and title", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: "1.0", type: "video", html: "<iframe />" }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(
            {
              __DEFAULT_SCOPE__: {
                "webapp.video-detail": {
                  itemInfo: {
                    itemStruct: {
                      desc: "Vídeo TikTok de teste",
                      author: { nickname: "BR viral shop", uniqueId: "br_viral_shop" },
                      video: { cover: "https://p16-common-sign.tiktokcdn.com/cover.jpg" },
                    },
                  },
                },
              },
            },
          )}</script>`,
          { status: 200 },
        ),
      );

    const preview = await fetchMediaPreview(
      "https://www.tiktok.com/@br_viral_shop/video/7700982616572415252?is_from_webapp=1&sender_device=pc",
      fetcher,
    );
    expect(preview).toEqual({
      platform: "TikTok",
      title: "Vídeo TikTok de teste",
      author: "BR viral shop",
      thumbnail: "https://p16-common-sign.tiktokcdn.com/cover.jpg",
    });
  });
  it("returns immediate fallback preview metadata for newly added platforms", async () => {
    const fetcher = vi.fn();
    await expect(
      fetchMediaPreview(
        "https://x.com/usuario/status/184000111222333444?utm_source=share",
        fetcher,
      ),
    ).resolves.toEqual({
      platform: "Twitter/X",
      title: "Mídia do Twitter/X",
      author: "",
      thumbnail: null,
    });
    await expect(
      fetchMediaPreview("https://soundcloud.com/artista-teste/faixa-teste", fetcher),
    ).resolves.toEqual({
      platform: "SoundCloud",
      title: "Mídia do SoundCloud",
      author: "",
      thumbnail: null,
    });
    await expect(
      fetchMediaPreview("https://www.reddit.com/r/brasil/comments/1abc2de/video/", fetcher),
    ).resolves.toEqual({
      platform: "Reddit",
      title: "Mídia do Reddit",
      author: "",
      thumbnail: null,
    });
    await expect(
      fetchMediaPreview("https://www.facebook.com/watch/?v=1234567890", fetcher),
    ).resolves.toEqual({
      platform: "Facebook",
      title: "Mídia do Facebook",
      author: "",
      thumbnail: null,
    });
    await expect(
      fetchMediaPreview("https://www.twitch.tv/videos/123456789", fetcher),
    ).resolves.toEqual({
      platform: "Twitch",
      title: "Mídia do Twitch",
      author: "",
      thumbnail: null,
    });
    await expect(fetchMediaPreview("https://vimeo.com/123456789", fetcher)).resolves.toEqual({
      platform: "Vimeo",
      title: "Mídia do Vimeo",
      author: "",
      thumbnail: null,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("connects each platform and URL shape to its supported media formats and handles photo carousels", async () => {
    expect(PLATFORM_CAPABILITIES.SoundCloud.formats).toEqual(["audio"]);
    expect(PLATFORM_CAPABILITIES.Pinterest.formats).toEqual(["photo", "video"]);
    expect(PLATFORM_CAPABILITIES.YouTube.formats).toEqual(["video", "audio"]);

    expect(inferFormatForUrl("https://soundcloud.com/artista/faixa", "SoundCloud")).toBe("audio");
    expect(inferFormatForUrl("https://www.pinterest.com/pin/123456789/", "Pinterest")).toBe(
      "photo",
    );
    expect(inferFormatForUrl("https://www.instagram.com/p/AbC123/", "Instagram")).toBe("photo");
    expect(inferFormatForUrl("https://x.com/user/status/123456789/photo/1", "Twitter/X")).toBe(
      "photo",
    );
    expect(inferFormatForUrl("https://i.redd.it/sample123.jpg", "Reddit")).toBe("photo");
    expect(inferFormatForUrl("https://www.facebook.com/photo/?fbid=123456789", "Facebook")).toBe(
      "photo",
    );
    expect(inferFormatForUrl("https://www.tiktok.com/@user/photo/735000000", "TikTok")).toBe(
      "photo",
    );

    expect(
      parseResolvedFile(
        { status: "tunnel", url: "https://resolver.example/tunnel", filename: "pin.jpg" },
        "https://resolver.example",
        "photo",
      ),
    ).toEqual({ url: "https://resolver.example/tunnel", filename: "pin.jpg" });

    const carouselFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [
            { type: "photo", url: "https://cdn.example.com/foto1.jpg" },
            { type: "photo", url: "https://cdn.example.com/foto2.png" },
          ],
        }),
      ),
    );
    const bundle = await requestClientDirectMediaBundle(
      { url: "https://www.instagram.com/p/AbC123/", mode: "photo" },
      carouselFetch,
    );
    expect(bundle.kind).toBe("photo");
    expect(bundle.items).toHaveLength(2);
    expect(bundle.items[0]).toMatchObject({
      url: "https://cdn.example.com/foto1.jpg",
      kind: "photo",
    });
    expect(bundle.items[0]?.filename).toMatch(/^media_\d+\.jpg$/);
    expect(bundle.items[1]).toMatchObject({
      url: "https://cdn.example.com/foto2.png",
      kind: "photo",
    });
    expect(bundle.items[1]?.filename).toMatch(/^media_\d+_2\.png$/);

    const videoOnlyFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [{ type: "video", url: "https://cdn.example.com/clip.mp4" }],
        }),
      ),
    );
    await expect(
      requestClientDirectMediaBundle(
        { url: "https://www.instagram.com/p/AbC123/", mode: "photo" },
        videoOnlyFetch,
      ),
    ).rejects.toThrow("apenas vídeo");
  });
  it("uses the actual picker type and exposes a video cover as a photo", async () => {
    const { normalizeCobaltPickerItems } = await import("@/lib/direct-media");
    const items = normalizeCobaltPickerItems(
      [{ type: "video", url: "https://cdn.example.com/reel.mp4", thumb: "https://cdn.example.com/reel-cover.webp" }],
      "photo",
    );
    expect(items).toEqual([{
      url: "https://cdn.example.com/reel-cover.webp",
      filename: expect.stringMatching(/^media_\\d+\\.webp$/),
      kind: "photo",
    }]);
  });

  it("extracts Pinterest preview and falls back to pin image when Cobalt returns error.api.fetch.critical", async () => {
    expect(isProxyableMediaCdn("https://i.pinimg.com/originals/25/57/b3/test.jpg")).toBe(true);
    expect(isProxyableMediaCdn("https://i.redd.it/abc123.png")).toBe(true);
    expect(isProxyableMediaCdn("https://evil.test/img.jpg")).toBe(false);

    const pinHtml = `<script id="__PWS_INITIAL_PROPS__" type="application/json">${JSON.stringify({
      initialReduxState: {
        pins: {
          "1115977982690084178": {
            grid_title: "Spider-Man Colagem",
            origin_pinner: { full_name: "Devoet" },
            images: {
              orig: {
                url: "https://i.pinimg.com/originals/25/57/b3/2557b3fe6272797926538ee448479bef.jpg",
              },
            },
          },
        },
      },
    })}</script>`;

    const previewFetcher = vi.fn().mockResolvedValueOnce(new Response(pinHtml, { status: 200 }));
    await expect(
      fetchMediaPreview("https://br.pinterest.com/pin/1115977982690084178/", previewFetcher),
    ).resolves.toEqual({
      platform: "Pinterest",
      title: "Spider-Man Colagem",
      author: "Devoet",
      thumbnail: "https://i.pinimg.com/originals/25/57/b3/2557b3fe6272797926538ee448479bef.jpg",
    });

    const fallbackFetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "error", error: { code: "error.api.fetch.critical" } }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(new Response(pinHtml, { status: 200 }));
    const resolved = await resolveDirectMedia(
      { url: "https://br.pinterest.com/pin/1115977982690084178/", format: "photo" },
      { endpoint: "https://resolver.example/" },
      fallbackFetcher,
    );
    expect(resolved.error).toBeNull();
    expect(resolved.file).toEqual({
      url: "https://i.pinimg.com/originals/25/57/b3/2557b3fe6272797926538ee448479bef.jpg",
      filename: "pinterest_1115977982690084178.jpg",
    });
  });
});
