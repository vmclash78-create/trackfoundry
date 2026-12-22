import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { setWorkerEnv } from "./lib/worker-env";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

async function injectPublicSupabaseConfig(response: Response, env: unknown): Promise<Response> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html") || !env || typeof env !== "object") return response;

  const bindings = env as Record<string, unknown>;
  const url = typeof bindings.SUPABASE_URL === "string" ? bindings.SUPABASE_URL.trim() : "";
  const key = typeof bindings.SUPABASE_PUBLISHABLE_KEY === "string" ? bindings.SUPABASE_PUBLISHABLE_KEY.trim() : "";

  if (!url || !key) {
    console.error("[TrackFoundry] Supabase public Worker bindings unavailable", {
      hasUrl: Boolean(url),
      hasPublishableKey: Boolean(key),
    });
    return response;
  }

  // Inject through Cloudflare's HTML parser instead of buffering/replacing HTML text.
  // This runs at the edge and places the bootstrap before all app scripts in <head>.
  const config = JSON.stringify({ url, key }).replace(/</g, "\\u003c");
  const script = `window.__TRACKFOUNDRY_SUPABASE__=Object.freeze(${config});`;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("cache-control", "no-store");

  return new HTMLRewriter()
    .on("head", {
      element(element) {
        element.prepend(`<script data-trackfoundry-runtime-config>${script}</script>`, { html: true });
      },
    })
    .transform(new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }));
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const runtimeEnv =
        env ?? (globalThis as typeof globalThis & { __env__?: unknown }).__env__;
      setWorkerEnv(runtimeEnv);
      const requestUrl = new URL(request.url);
      if (requestUrl.pathname === "/api/shortcut") {
        const { handleShortcutRequest } = await import("./lib/shortcut.server");
        return await handleShortcutRequest(request, { workerEnv: runtimeEnv });
      }
      if (requestUrl.pathname === "/api/status") {
        const { handleServiceStatusRequest } = await import("./lib/service-status.server");
        return await handleServiceStatusRequest(request);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, runtimeEnv, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return await injectPublicSupabaseConfig(normalized, runtimeEnv);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
