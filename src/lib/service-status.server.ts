import { getMediaResolverStatus } from "./media-resolver-config.server";
import { getWorkerEnv } from "./worker-env";

const STATUS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

/** Public status deliberately excludes endpoints, keys, hostnames and internal errors. */
export async function handleServiceStatusRequest(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: STATUS_HEADERS });
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ ok: false, error: "Método não suportado." }), { status: 405, headers: STATUS_HEADERS });
  }
  const resolver = await getMediaResolverStatus();
  // Diagnostic booleans only: never return the actual URL or any key.
  const supabaseConfig = {
    hasUrl: Boolean(getWorkerEnv("SUPABASE_URL")),
    hasPublishableKey: Boolean(getWorkerEnv("SUPABASE_PUBLISHABLE_KEY")),
    hasServiceRoleKey: Boolean(getWorkerEnv("SUPABASE_SERVICE_ROLE_KEY")),
  };
  return new Response(JSON.stringify({ ok: true, services: { mediaResolver: resolver }, diagnostics: { supabaseConfig } }), {
    status: 200,
    headers: STATUS_HEADERS,
  });
}
