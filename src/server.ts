import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type WorkerBindings = Record<string, unknown>;
type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

/**
 * Cloudflare passes Worker bindings as the second argument to fetch().
 * The existing server modules use process.env, so bridge string bindings
 * before loading any route or TanStack server entry. This runs only in the
 * Worker server bundle; secrets are never serialized to the browser.
 */
function applyWorkerBindings(env: unknown): void {
  if (!env || typeof env !== "object") {
    throw new Error("Cloudflare Worker bindings are unavailable.");
  }

  const processLike = (globalThis as typeof globalThis & {
    process?: { env?: Record<string, string | undefined> };
  }).process;
  if (!processLike?.env) {
    throw new Error(
      "Cloudflare Worker process.env is unavailable. Enable nodejs_compat for this Worker.",
    );
  }

  for (const [name, value] of Object.entries(env as WorkerBindings)) {
    if (typeof value === "string") {
      processLike.env[name] = value;
    }
  }
}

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

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      // Apply bindings before importing any server module that reads process.env.
      applyWorkerBindings(env);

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
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
