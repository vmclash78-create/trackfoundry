import { createServerFn } from "@tanstack/react-start";
import { setBriefSchema } from "@/lib/set-order";

export const suggestSetFn = createServerFn({ method: "POST" })
  .inputValidator(setBriefSchema)
  .handler(async ({ data }) => {
    const { suggestSet } = await import("@/lib/curation.server");
    return suggestSet(data);
  });