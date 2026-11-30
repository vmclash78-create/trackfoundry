export function parseYoutubeLinks(input: string) {
  const parts = input
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean);
  const links = new Map<string, string>();
  const invalid: string[] = [];
  for (const part of parts) {
    try {
      const url = new URL(part);
      const host = url.hostname.toLowerCase();
      const youtube = [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
      ].includes(host);
      const short = host === "youtu.be";
      const segments = url.pathname.split("/").filter(Boolean);
      const id = short
        ? segments[0]
        : youtube
          ? url.pathname === "/watch"
            ? url.searchParams.get("v")
            : ["shorts", "live", "embed"].includes(segments[0] || "")
              ? segments[1]
              : undefined
          : undefined;
      if (!["https:", "http:"].includes(url.protocol) || !id || !/^[\w-]{11}$/.test(id)) {
        invalid.push(part);
      } else links.set(id, `https://www.youtube.com/watch?v=${id}`);
    } catch {
      invalid.push(part);
    }
  }
  return { links: [...links.values()], invalid };
}
