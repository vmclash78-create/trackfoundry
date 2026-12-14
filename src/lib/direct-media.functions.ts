import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { directMediaSchema, isProxyableMediaCdn } from "./direct-media";

const MAX_PROXY_BYTES = 15 * 1024 * 1024;

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const resolveDirectMediaFn = createServerFn({ method: "POST" })
  .inputValidator(directMediaSchema)
  .handler(async ({ data }) => {
    const { resolveDirectMedia } = await import("./direct-media.server");
    const endpoint =
      process.env["DIRECT_RESOLVER_URL"] ||
      process.env["MEDIA_RESOLVER_URL"] ||
      "https://trackfoundry-cobalt.onrender.com/";
    const key = process.env["MEDIA_RESOLVER_KEY"];
    return resolveDirectMedia(data, { ...(endpoint ? { endpoint } : {}), ...(key ? { key } : {}) });
  });

export const previewDirectMediaFn = createServerFn({ method: "POST" })
  .inputValidator((d) => directMediaSchema.pick({ url: true }).parse(d))
  .handler(async ({ data }) => {
    const { fetchMediaPreview } = await import("./media-preview.server");
    return { preview: await fetchMediaPreview(data.url) };
  });

export const proxyMediaBlobFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        url: z
          .string()
          .url()
          .max(2000)
          .refine((value) => isProxyableMediaCdn(value), "CDN não permitida."),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const response = await fetch(data.url, {
      signal: AbortSignal.timeout(15000),
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") || "";
    if (
      !contentType.startsWith("image/") &&
      !contentType.startsWith("video/") &&
      !contentType.startsWith("audio/")
    ) {
      return null;
    }
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_PROXY_BYTES) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_PROXY_BYTES) return null;
    return {
      base64: uint8ToBase64(bytes),
      contentType: contentType.split(";")[0] || "application/octet-stream",
    };
  });
