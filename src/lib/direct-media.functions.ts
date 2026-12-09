import { createServerFn } from "@tanstack/react-start";
import { directMediaSchema } from "./direct-media";

export const resolveDirectMediaFn = createServerFn({ method: "POST" })
  .inputValidator(directMediaSchema)
  .handler(async ({ data }) => {
    const { resolveDirectMedia } = await import("./direct-media.server");
    const endpoint = process.env["MEDIA_RESOLVER_URL"];
    const key = process.env["MEDIA_RESOLVER_KEY"];
    return resolveDirectMedia(data, { ...(endpoint ? { endpoint } : {}), ...(key ? { key } : {}) });
  });
