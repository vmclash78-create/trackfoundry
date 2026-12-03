import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { lookupVideo, searchYoutube } from "./youtube-catalog.server";

export const searchYoutubeFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({ query: z.string().trim().min(1).max(200), continuation: z.string().max(4000).optional() })
      .parse(d),
  )
  .handler(async ({ data }) => {
    try {
      return { ...(await searchYoutube(data.query, data.continuation)), error: null };
    } catch (error) {
      console.error("YouTube search failed", error);
      return { tracks: [], continuation: null, error: "A busca do YouTube está indisponível agora. Tente novamente." };
    }
  });

export const importYoutubeFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ ids: z.array(z.string().regex(/^[\w-]{11}$/)).min(1).max(50) }).parse(d),
  )
  .handler(async ({ data }) => {
    const ids = [...new Set(data.ids)];
    const results = await Promise.allSettled(ids.map((id) => lookupVideo(id)));
    return {
      tracks: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
      failed: ids.filter((_, i) => results[i]?.status === "rejected"),
    };
  });
