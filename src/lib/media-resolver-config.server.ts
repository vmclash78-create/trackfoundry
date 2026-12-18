/** Server-only configuration for the authorised media resolver. */
export const EXISTING_COBALT_RESOLVER_URL = "https://trackfoundry-cobalt.onrender.com/";

export type MediaResolverConfig = {
  endpoint?: string;
  key?: string;
  source: "MEDIA_RESOLVER_URL" | "DIRECT_RESOLVER_URL" | "BUILT_IN_COBALT" | null;
};

function normalizeEndpoint(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const endpoint = new URL(value.trim());
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    ) return undefined;
    return endpoint.href;
  } catch {
    return undefined;
  }
}

export function getMediaResolverConfig(env: Record<string, string | undefined> = process.env): MediaResolverConfig {
  const mediaEndpoint = normalizeEndpoint(env.MEDIA_RESOLVER_URL);
  if (mediaEndpoint) return { endpoint: mediaEndpoint, key: env.MEDIA_RESOLVER_KEY, source: "MEDIA_RESOLVER_URL" };

  const legacyEndpoint = normalizeEndpoint(env.DIRECT_RESOLVER_URL);
  if (legacyEndpoint) return { endpoint: legacyEndpoint, key: env.MEDIA_RESOLVER_KEY, source: "DIRECT_RESOLVER_URL" };

  // This is the already-integrated TrackFoundry Cobalt instance. Keeping this
  // fallback server-only makes web and Shortcut resolution identical.
  return { endpoint: EXISTING_COBALT_RESOLVER_URL, source: "BUILT_IN_COBALT" };
}

export async function getMediaResolverStatus(
  fetcher: typeof fetch = fetch,
  config = getMediaResolverConfig(),
): Promise<{ configured: boolean; reachable: boolean; source: MediaResolverConfig["source"] }> {
  if (!config.endpoint) return { configured: false, reachable: false, source: null };
  try {
    // A resolver may not expose a health route; any HTTP response proves the origin is reachable.
    await fetcher(config.endpoint, { method: "OPTIONS", redirect: "manual", signal: AbortSignal.timeout(5000) });
    return { configured: true, reachable: true, source: config.source };
  } catch {
    return { configured: true, reachable: false, source: config.source };
  }
}
