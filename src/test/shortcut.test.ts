// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { getIosShortcutRunUrl, parseOfficialIcloudShortcutUrl } from "@/lib/ios-shortcut";
import { handleShortcutRequest } from "@/lib/shortcut.server";
import { handleServiceStatusRequest } from "@/lib/service-status.server";

describe("iOS Shortcut API (/api/shortcut)", () => {
  it("builds the direct URL for an installed iOS shortcut", () => {
    expect(getIosShortcutRunUrl()).toBe("shortcuts://run-shortcut?name=TrackFoundry");
  });

  it("returns API capabilities when called without a url query param", async () => {
    const response = await handleShortcutRequest(
      new Request("https://trackfoundry.app/api/shortcut"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      platforms: string[];
      formats: string[];
    };
    expect(body.ok).toBe(true);
    expect(body.platforms).toContain("Pinterest");
    expect(body.platforms).toContain("Instagram");
    expect(body.formats).toEqual(["auto", "video", "audio", "photo"]);
  });

  it("returns CORS headers for iOS and a public status response without secrets", async () => {
    const preflight = await handleShortcutRequest(
      new Request("https://trackfoundry.app/api/shortcut", { method: "OPTIONS" }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const status = await handleServiceStatusRequest(
      new Request("https://trackfoundry.app/api/status"),
    );
    const payload = await status.json() as { ok: boolean; services: { mediaResolver: unknown } };
    expect(status.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(JSON.stringify(payload)).not.toContain("MEDIA_RESOLVER_KEY");
  });

  it("rejects invalid links and unsupported platform formats with 400", async () => {
    const badUrl = await handleShortcutRequest(
      new Request("https://trackfoundry.app/api/shortcut?url=https://evil.test/video"),
    );
    expect(badUrl.status).toBe(400);

    const badFormat = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=https://soundcloud.com/artista/faixa&format=video",
      ),
    );
    expect(badFormat.status).toBe(400);
  });

  it("resolves Pinterest pin JSON via POST with auto format and streams file bytes when download=1", async () => {
    const pinHtml = `<script id="__PWS_INITIAL_PROPS__" type="application/json">${JSON.stringify({
      initialReduxState: {
        pins: {
          "1115977982690084178": {
            grid_title: "Spider-Man",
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

    const jsonFetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "error", error: { code: "error.api.fetch.critical" } }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(new Response(pinHtml, { status: 200 }));

    const jsonRes = await handleShortcutRequest(
      new Request("https://trackfoundry.app/api/shortcut", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://br.pinterest.com/pin/1115977982690084178/",
          format: "auto",
        }),
      }),
      { endpoint: "https://resolver.example/", fetcher: jsonFetcher },
    );

    expect(jsonRes.status).toBe(200);
    const data = (await jsonRes.json()) as {
      ok: boolean;
      platform: string;
      format: string;
      kind: string;
      filename: string;
      downloadUrl: string;
    };
    expect(data).toMatchObject({
      ok: true,
      platform: "Pinterest",
      format: "photo",
      kind: "photo",
      filename: "pinterest_1115977982690084178.jpg",
    });
    expect(data.downloadUrl).toContain("/api/shortcut?url=");
    expect(data.downloadUrl).toContain("download=1");

    const imgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const fileFetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "error", error: { code: "error.api.fetch.critical" } }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(new Response(pinHtml, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(imgBytes, { status: 200, headers: { "Content-Type": "image/jpeg" } }),
      );

    const fileRes = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=https%3A%2F%2Fbr.pinterest.com%2Fpin%2F1115977982690084178%2F&format=auto&download=1",
      ),
      { endpoint: "https://resolver.example/", fetcher: fileFetcher },
    );
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get("Content-Type")).toBe("image/jpeg");
    expect(fileRes.headers.get("Content-Disposition")).toBe(
      'attachment; filename="pinterest_1115977982690084178.jpg"',
    );
    expect(new Uint8Array(await fileRes.arrayBuffer())).toEqual(imgBytes);
  });

  it("expands Instagram share short links to their canonical reel URL", async () => {
    const redirectResponse = new Response("<html></html>", { status: 200 });
    Object.defineProperty(redirectResponse, "url", {
      value: "https://www.instagram.com/reel/Dg8VYPwS7NY/",
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(redirectResponse)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "redirect",
            url: "https://cdn.example.com/reel.mp4",
            filename: "reel.mp4",
          }),
          { status: 200 },
        ),
      );

    const response = await handleShortcutRequest(
      new Request(
        `https://trackfoundry.pages.dev/api/shortcut?url=${encodeURIComponent("https://www.instagram.com/share/F0_ni75l3")}&format=auto&shortcut=1`,
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { ok: boolean; platform: string };
    expect(payload).toMatchObject({ ok: true, platform: "Instagram" });
    const resolverCall = fetcher.mock.calls[1];
    expect(resolverCall?.[1]?.body).toContain("https://www.instagram.com/reel/Dg8VYPwS7NY/");
  });

  it("resolves Instagram share links from canonical metadata when attribute order varies", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(
        '<html><head><meta content="https://www.instagram.com/stories/public_user/123456789/" property="og:url"></head></html>',
        { status: 200 },
      ))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ status: "error", error: { code: "error.api.link.unsupported" } }),
        { status: 400 },
      ));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=" +
          encodeURIComponent("https://www.instagram.com/share/AbCdEf123") +
          "&format=video&shortcut=1",
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    const payload = await response.json() as { ok: boolean; platform: string; error: string };
    expect(payload.ok).toBe(false);
    expect(payload.platform).toBe("Instagram");
    expect(payload.error).toContain("Story");
    expect(fetcher.mock.calls[1]?.[1]?.body).toContain(
      "https://www.instagram.com/stories/public_user/123456789/",
    );
  });

  it("returns a clear error when Instagram does not expose a share link destination", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(
      new Response("<html><head></head><body>Login required</body></html>", { status: 200 }),
    );

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=" +
          encodeURIComponent("https://www.instagram.com/share/AbCdEf123") +
          "&shortcut=1",
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    const payload = await response.json() as { ok: boolean; error: string };
    expect(response.status).toBe(200);
    expect(payload.ok).toBe(false);
    expect(payload.error).toContain("não revelou o destino");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("uses the dedicated Instagram Stories extractor for active story URLs", async () => {
    vi.stubEnv("INSTAGRAM_STORY_API_URL", "https://stories.example.com");
    vi.stubEnv("INSTAGRAM_STORY_API_KEY", "test-story-key");
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      username: "public_user",
      items: [
        { id: "123456789", type: "video", url: "https://scontent.cdninstagram.com/story.mp4", filename: "story.mp4" },
        { id: "123456790", type: "photo", url: "https://scontent.cdninstagram.com/story.jpg", filename: "story.jpg" },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=" +
          encodeURIComponent("https://www.instagram.com/stories/public_user/123456789/") +
          "&format=auto&shortcut=1",
        { headers: { "CF-Connecting-IP": "198.51.100.41" } },
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    const payload = await response.json() as {
      ok: boolean;
      platform: string;
      kind: string;
      filename: string;
      url: string;
    };
    expect(payload).toMatchObject({
      ok: true,
      platform: "Instagram",
      kind: "video",
      filename: "instagram_story_public_user_123456789.mp4",
      url: "https://scontent.cdninstagram.com/story.mp4",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toContain("/v1/stories/public_user?story_id=123456789");
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ "X-API-Key": "test-story-key" });
    vi.unstubAllEnvs();
  });

  it("returns a setup error instead of falling back to Cobalt for Instagram Stories", async () => {
    vi.stubEnv("INSTAGRAM_STORY_API_URL", "");
    vi.stubEnv("INSTAGRAM_STORY_API_KEY", "");
    const fetcher = vi.fn();
    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=" +
          encodeURIComponent("https://www.instagram.com/stories/public_user/") +
          "&format=auto&shortcut=1",
        { headers: { "CF-Connecting-IP": "198.51.100.42" } },
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );
    const payload = await response.json() as { ok: boolean; error: string };
    expect(payload.ok).toBe(false);
    expect(payload.error).toContain("INSTAGRAM_STORY_API_URL");
    expect(fetcher).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("resolves Instagram share shortlinks with the authenticated Stories service", async () => {
    vi.stubEnv("INSTAGRAM_STORY_API_URL", "https://stories.example.com");
    vi.stubEnv("INSTAGRAM_STORY_API_KEY", "test-story-key");
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("<html><head></head></html>", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        url: "https://www.instagram.com/stories/public_user/123456789/",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        username: "public_user",
        items: [{ id: "123456789", type: "video", url: "https://scontent.cdninstagram.com/story.mp4" }],
      }), { status: 200 }));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=" +
          encodeURIComponent("https://www.instagram.com/share/AbCdEf123") +
          "&format=auto&shortcut=1",
        { headers: { "CF-Connecting-IP": "198.51.100.43" } },
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );
    const payload = await response.json() as { ok: boolean; kind: string; url: string };
    expect(payload).toMatchObject({
      ok: true,
      kind: "video",
      url: "https://scontent.cdninstagram.com/story.mp4",
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("/v1/resolve-share");
    expect(String(fetcher.mock.calls[2]?.[0])).toContain("/v1/stories/public_user?story_id=123456789");
    vi.unstubAllEnvs();
  });

  it("redirects download=1 to external CDN URL for Cobalt redirect responses", async () => {
    const redirectFetcher = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "redirect",
          url: "https://cdn.example.com/video.mp4",
          filename: "clip.mp4",
        }),
        { status: 200 },
      ),
    );

    const res = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.app/api/shortcut?url=https%3A%2F%2Fvimeo.com%2F76979871&format=video&download=1",
      ),
      { endpoint: "https://resolver.example/", fetcher: redirectFetcher },
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://cdn.example.com/video.mp4");
  });

  it("streams bytes with MIME and filename for Cobalt alwaysProxy tunnels", async () => {
    const bytes = new Uint8Array([0, 1, 2, 3]);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "tunnel",
            url: "https://resolver.example/tunnel?id=fresh",
            filename: "video.mp4",
          }),
        ),
      )
      .mockResolvedValueOnce(new Response(bytes, { headers: { "Content-Type": "video/mp4" } }));
    const response = await handleShortcutRequest(
      new Request("https://trackfoundry.app/api/shortcut?url=https%3A%2F%2Fvimeo.com%2F76979871&format=video&download=1&shortcut=1"),
      { endpoint: "https://resolver.example/", fetcher },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="video.mp4"');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it("extracts shared text URLs, returns HTTP 200 error payloads with shortcut=1, and supports carousel index download", async () => {
    const iosErrRes = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.pages.dev/api/shortcut?url=https://evil.test/video&shortcut=1",
      ),
    );
    expect(iosErrRes.status).toBe(200);
    const errBody = (await iosErrRes.json()) as { ok: boolean; error: string };
    expect(errBody.ok).toBe(false);
    expect(errBody.error).toContain("Link inválido");

    const pickerFetcher = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [
            { type: "photo", url: "https://cdn.example.com/p1.jpg" },
            { type: "photo", url: "https://cdn.example.com/p2.jpg" },
          ],
        }),
        { status: 200 },
      ),
    );

    const jsonRes = await handleShortcutRequest(
      new Request(
        `https://trackfoundry.pages.dev/api/shortcut?url=${encodeURIComponent(
          "Confira esse post https://www.instagram.com/p/AbCdEf123/",
        )}&format=auto&shortcut=1`,
      ),
      { endpoint: "https://resolver.example/", fetcher: pickerFetcher },
    );
    expect(jsonRes.status).toBe(200);
    const body = (await jsonRes.json()) as {
      ok: boolean;
      kind: string;
      items: Array<{ url: string; downloadUrl: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.kind).toBe("photo");
    expect(body.items).toHaveLength(2);
    expect(body.items[0]?.downloadUrl).toContain("download=1");
    expect(body.items[1]?.downloadUrl).toContain("index=1");

    const secondItemFetcher = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [
            { type: "photo", url: "https://cdn.example.com/p1.jpg" },
            { type: "photo", url: "https://cdn.example.com/p2.jpg" },
          ],
        }),
        { status: 200 },
      ),
    );

    const secondItemRes = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.pages.dev/api/shortcut?url=https%3A%2F%2Fwww.instagram.com%2Fp%2FAbCdEf123%2F&format=photo&download=1&index=1",
      ),
      { endpoint: "https://resolver.example/", fetcher: secondItemFetcher },
    );
    expect(secondItemRes.status).toBe(302);
    expect(secondItemRes.headers.get("Location")).toBe("https://cdn.example.com/p2.jpg");
  });

  it("returns the complete item contract consumed by the iOS shortcut", async () => {
    const resolver = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "picker",
          picker: [
            { type: "video", url: "https://cdn.example.com/clip.mp4" },
            { type: "photo", url: "https://cdn.example.com/cover.jpg" },
            { type: "audio", url: "https://cdn.example.com/sound.mp3" },
          ],
        }),
        { status: 200 },
      ),
    );

    const response = await handleShortcutRequest(
      new Request(
        `https://trackfoundry.pages.dev/api/shortcut?url=${encodeURIComponent("https://www.instagram.com/p/AbCdEf123/")}&format=video&shortcut=1`,
      ),
      { endpoint: "https://resolver.example/", fetcher: resolver },
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      ok: boolean;
      kind: string;
      downloadUrl: string;
      items: Array<{ kind: string; filename: string; downloadUrl: string }>;
    };

    expect(payload.ok).toBe(true);
    expect(payload.downloadUrl).toContain("download=1");
    expect(payload.items).toHaveLength(3);
    expect(payload.items.map((item) => item.kind)).toEqual(["video", "photo", "audio"]);
    expect(payload.items.every((item) => item.filename.length > 0)).toBe(true);
    expect(payload.items.every((item) => item.downloadUrl.includes("download=1"))).toBe(true);
    expect(payload.items[1]?.downloadUrl).toContain("index=1");
    expect(payload.items[2]?.downloadUrl).toContain("index=2");
  });

  it("uses the Instagram preview cover when Foto is selected for a Reel", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: "redirect",
        url: "https://cdn.example.com/reel.mp4",
        filename: "reel.mp4",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(
        '<img class="EmbeddedMediaImage" src="https://cdn.example.com/reel-cover.jpg">',
        { status: 200 },
      ));

    const response = await handleShortcutRequest(
      new Request(
        `https://trackfoundry.pages.dev/api/shortcut?url=${encodeURIComponent("https://www.instagram.com/reel/AbCdEf123/")}&format=photo&shortcut=1`,
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    expect(response.status).toBe(200);
    const payload = await response.json() as {
      ok: boolean;
      format: string;
      kind: string;
      filename: string;
      url: string;
    };
    expect(payload).toMatchObject({
      ok: true,
      format: "photo",
      kind: "photo",
      filename: "instagram_AbCdEf123.jpg",
      url: "https://cdn.example.com/reel-cover.jpg",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("falls back to individual Instagram carousel photos when Cobalt fails on a mixed carousel", async () => {
    const embedHtml = JSON.stringify({
      carousel_media: [
        { display_url: "https://scontent.cdninstagram.com/photo-one.jpg" },
        { video_url: "https://scontent.cdninstagram.com/video-one.mp4" },
        { display_url: "https://scontent.cdninstagram.com/photo-two.jpg" },
      ],
    });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "error", error: { code: "error.api.fetch" } }), { status: 400 }),
      )
      .mockResolvedValueOnce(new Response(embedHtml, { status: 200 }));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.pages.dev/api/shortcut?url=https%3A%2F%2Fwww.instagram.com%2Fp%2FAbCdEf123%2F&format=photo&shortcut=1",
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    expect(response.status).toBe(200);
    const payload = await response.json() as {
      ok: boolean;
      kind: string;
      items: Array<{ kind: string; filename: string; downloadUrl: string }>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.kind).toBe("photo");
    expect(payload.items).toHaveLength(2);
    expect(payload.items.map((item) => item.kind)).toEqual(["photo", "photo"]);
    expect(payload.items[0]?.filename).toBe("instagram_AbCdEf123_1.jpg");
    expect(payload.items[1]?.downloadUrl).toContain("index=1");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps Instagram carousel videos available when video is selected", async () => {
    const embedHtml = JSON.stringify({
      carousel_media: [
        { display_url: "https://scontent.cdninstagram.com/photo-one.jpg" },
        { video_url: "https://scontent.cdninstagram.com/video-one.mp4" },
        { video_url: "https://scontent.cdninstagram.com/video-two.mp4" },
      ],
    });
    const fetcher = vi.fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "error", error: { code: "error.api.fetch" } }), { status: 400 }),
      )
      .mockResolvedValueOnce(new Response(embedHtml, { status: 200 }));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.pages.dev/api/shortcut?url=https%3A%2F%2Fwww.instagram.com%2Fp%2FAbCdEf123%2F&format=video&shortcut=1",
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    const payload = await response.json() as {
      ok: boolean;
      items: Array<{ kind: string; filename: string }>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.items).toHaveLength(2);
    expect(payload.items.map((item) => item.kind)).toEqual(["video", "video"]);
    expect(payload.items[1]?.filename).toBe("instagram_AbCdEf123_2.mp4");
  });

  it("extracts Instagram carousel media from newer image and video version payloads", async () => {
    const embedHtml = `<script type="application/json">${JSON.stringify({
      carousel_media: [
        { image_versions2: { candidates: [{ url: "https://scontent.cdninstagram.com/photo-new.jpg" }] } },
        { video_versions: [{ url: "https://scontent.cdninstagram.com/video-new.mp4" }] },
        { image_versions2: { candidates: [{ url: "https://scontent.cdninstagram.com/photo-second.jpg" }] } },
      ],
    })}</script>`;
    const fetcher = vi.fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "error", error: { code: "error.api.fetch" } }), { status: 400 }),
      )
      .mockResolvedValueOnce(new Response(embedHtml, { status: 200 }));

    const response = await handleShortcutRequest(
      new Request(
        "https://trackfoundry.pages.dev/api/shortcut?url=https%3A%2F%2Fwww.instagram.com%2Fp%2FAbCdEf123%2F&format=photo&shortcut=1",
      ),
      { endpoint: "https://resolver.example/", fetcher },
    );

    const payload = await response.json() as {
      ok: boolean;
      items: Array<{ kind: string; url: string }>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.items).toHaveLength(2);
    expect(payload.items.map((item) => item.kind)).toEqual(["photo", "photo"]);
    expect(payload.items[0]?.url).toContain("photo-new.jpg");
    expect(payload.items[1]?.url).toContain("photo-second.jpg");
  });

  it("validates official Apple iCloud Shortcut URLs and rejects placeholders", () => {
    expect(
      parseOfficialIcloudShortcutUrl(
        "https://www.icloud.com/shortcuts/9b2c8e1d4a7f41e8b3c2d9a0f1234567",
      ),
    ).toBe("https://www.icloud.com/shortcuts/9b2c8e1d4a7f41e8b3c2d9a0f1234567");
    expect(
      parseOfficialIcloudShortcutUrl("https://icloud.com/shortcuts/abcdef1234567890abcdef/"),
    ).toBe("https://www.icloud.com/shortcuts/abcdef1234567890abcdef");
    expect(
      parseOfficialIcloudShortcutUrl("https://www.icloud.com/shortcuts/0000000000000000"),
    ).toBeNull();
    expect(
      parseOfficialIcloudShortcutUrl("https://www.icloud.com/shortcuts/placeholder123456"),
    ).toBeNull();
    expect(
      parseOfficialIcloudShortcutUrl("https://evil.test/shortcuts/abcdef1234567890"),
    ).toBeNull();
    expect(parseOfficialIcloudShortcutUrl("")).toBeNull();
  });
});
