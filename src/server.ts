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

  // Never expose the service-role key. These two values are explicitly public Supabase config.
  if (!url || !key) {
    console.error("[TrackFoundry] Supabase public Worker bindings unavailable", {
      hasUrl: Boolean(url),
      hasPublishableKey: Boolean(key),
    });
    return response;
  }

  const config = JSON.stringify({ url, key }).replace(/</g, "\\u003c");
  const script = `<script data-trackfoundry-runtime-config>window.__TRACKFOUNDRY_SUPABASE__=Object.freeze(${config});</script>`;
  const html = await response.text();

  // Insert immediately after the opening head tag. Fall back to the document start
  // (after doctype) so the config is always parsed before deferred/module app scripts.
  const headMatch = html.match(/<head(?:\\s[^>]*)?>/i);
  let updatedHtml: string;
  if (headMatch && typeof headMatch.index === "number") {
    const insertAt = headMatch.index + headMatch[0].length;
    updatedHtml = html.slice(0, insertAt) + script + html.slice(insertAt);
  } else {
    const doctypeMatch = html.match(/^\\s*<!doctype[^>]*>/i);
    if (doctypeMatch) {
      const insertAt = doctypeMatch[0].length;
      updatedHtml = html.slice(0, insertAt) + script + html.slice(insertAt);
    } else {
      updatedHtml = script + html;
    }
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(updatedHtml, { status: response.status, statusText: response.statusText, headers });
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      setWorkerEnv(env);
      const requestUrl = new URL(request.url);
      if (requestUrl.pathname === "/api/shortcut") {
        const { handleShortcutRequest } = await import("./lib/shortcut.server");
        return await handleShortcutRequest(request);
      }
      if (requestUrl.pathname === "/api/status") {
        const { handleServiceStatusRequest } = await import("./lib/service-status.server");
        return await handleServiceStatusRequest(request);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      return await injectPublicSupabaseConfig(normalized, env);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
