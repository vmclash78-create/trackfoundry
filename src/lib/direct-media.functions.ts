import { createServerFn } from "@tanstack/react-start";
import { directMediaSchema } from "./direct-media";

export const resolveDirectMediaFn = createServerFn({ method: "POST" })
  .inputValidator(directMediaSchema)
  .handler(async ({ data }) => {
    const { resolveDirectMedia } = await import("./direct-media.server");
    const endpoint = process.env["DIRECT_RESOLVER_URL"] || process.env["MEDIA_RESOLVER_URL"] || "https://trackfoundry-cobalt.onrender.com/";
    const key = process.env["MEDIA_RESOLVER_KEY"];
    return resolveDirectMedia(data, { ...(endpoint ? { endpoint } : {}), ...(key ? { key } : {}) });
  });

export const previewDirectMediaFn = createServerFn({ method: "POST" })
  .inputValidator((d) => directMediaSchema.pick({ url: true }).parse(d))
  .handler(async ({ data }) => {
    const { fetchMediaPreview } = await import("./media-preview.server");
    return { preview: await fetchMediaPreview(data.url) };
  });
