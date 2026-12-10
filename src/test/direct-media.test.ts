import { describe, expect, it, vi } from "vitest";
import {
  DIRECT_RESOLVER_DEFAULT_URL,
  directMediaSchema,
  isTunnelMediaUrl,
  parseResolvedFile,
  requestClientDirectMedia,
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
    expect(socialPlatform("https://youtu.be/abcdefghijk")).toBe("YouTube");
    expect(socialPlatform("https://vm.tiktok.com/abc123/")).toBe("TikTok");
  });
  it("rejects lookalike domains, credentials, private hosts and non-video pages", () => {
    for (const url of ["https://tiktok.com.evil.test/@a/video/123", "https://127.0.0.1/video", "https://user:pass@www.instagram.com/reel/abc/", "http://youtu.be/abcdefghijk", "https://www.instagram.com/accounts/login/", "https://youtube.com/"]) expect(directMediaSchema.safeParse({ ...input, url }).success).toBe(false);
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
  it("sanitizes tracking parameters while preserving essential query params", () => {
    expect(
      sanitizeDirectMediaUrl(" https://www.instagram.com/reel/abc_123/?igsh=xyz&utm_source=ig_web_copy_link "),
    ).toBe("https://www.instagram.com/reel/abc_123/");
    expect(
      sanitizeDirectMediaUrl("https://www.tiktok.com/@br_viral_shop/video/7700982616572415252?is_from_webapp=1&sender_device=pc"),
    ).toBe("https://www.tiktok.com/@br_viral_shop/video/7700982616572415252");
    expect(
      sanitizeDirectMediaUrl("https://www.youtube.com/watch?v=abcdefghijk&utm_medium=social&fbclid=123"),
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
  it("throws descriptive errors for invalid or failed client resolver responses", async () => {
    await expect(
      requestClientDirectMedia(
        { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
        vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: "Rate limited" }), { status: 429 })),
      ),
    ).rejects.toThrow("Rate limited");

    await expect(
      requestClientDirectMedia(
        { url: "https://www.instagram.com/reel/abc_123/", mode: "video" },
        vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "redirect", url: "javascript:alert(1)" }))),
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
          `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({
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
          })}</script>`,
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
});
