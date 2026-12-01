export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  fileName: string;
  url: string;
  sourceUrl: string;
  imageUrl: string;
  duration?: number;
  file?: File;
  youtubeId?: string;
}

interface ArchiveFile {
  name: string;
  format?: string;
  title?: string;
  creator?: string;
  length?: string | number;
}
interface ArchiveMetadata {
  metadata?: { title?: string | string[]; creator?: string | string[] };
  files?: ArchiveFile[];
}
const text = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value.join(", ") : value || "";

export function parseDuration(value: string | number | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const seconds =
    typeof value === "number"
      ? value
      : value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

async function readJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("O catálogo está indisponível. Tente novamente.");
  return response.json() as Promise<T>;
}

export async function searchMusic(query: string, page: number, signal: AbortSignal) {
  const term = query.replace(/[\\"()]/g, " ").trim();
  if (!term) throw new Error("Digite o nome da música ou do artista.");
  const url = new URL("https://archive.org/advancedsearch.php");
  url.search = new URLSearchParams({
    q: `mediatype:audio AND (format:"VBR MP3" OR format:"MP3" OR format:"128Kbps MP3") AND (title:("${term}") OR creator:("${term}"))`,
    output: "json",
    rows: "8",
    page: String(page),
    "fl[]": "identifier",
  }).toString();
  const data = await readJson<{ response: { numFound: number; docs: { identifier: string }[] } }>(
    url.href,
    signal,
  );
  const items = await Promise.allSettled(
    data.response.docs.map(async ({ identifier }) => {
      const metadata = await readJson<ArchiveMetadata>(
        `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
        signal,
      );
      return (metadata.files || [])
        .filter((file) => /\.mp3$/i.test(file.name))
        .map((file): MusicTrack => ({
          id: `${identifier}/${file.name}`,
          title: file.title || file.name.replace(/\.mp3$/i, ""),
          artist: file.creator || text(metadata.metadata?.creator),
          album: text(metadata.metadata?.title),
          fileName: file.name.split("/").at(-1) || "musica.mp3",
          url: `https://archive.org/download/${encodeURIComponent(identifier)}/${file.name.split("/").map(encodeURIComponent).join("/")}`,
          sourceUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
          imageUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          ...(parseDuration(file.length) === undefined
            ? {}
            : { duration: parseDuration(file.length) as number }),
        }));
    }),
  );
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  if (items.length && items.every((item) => item.status === "rejected"))
    throw new Error("Não foi possível carregar as músicas. Tente novamente.");
  return {
    tracks: items.flatMap((item) => (item.status === "fulfilled" ? item.value : [])),
    hasMore: page * 8 < data.response.numFound,
    partial: items.some((item) => item.status === "rejected"),
  };
}
