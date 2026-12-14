// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleShortcutRequest } from "@/lib/shortcut.server";

describe("iOS Shortcut API (/api/shortcut)", () => {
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
});
