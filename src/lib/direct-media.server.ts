import { directMediaSchema, parseResolvedFile, type DirectMediaInput, type DirectMediaResult } from "./direct-media";

export async function resolveDirectMedia(input: DirectMediaInput, config: { endpoint?: string; key?: string }, request: typeof fetch = fetch): Promise<DirectMediaResult> {
  const data = directMediaSchema.parse(input);
  if (!config.endpoint) return { file: null, error: "O download direto ainda precisa de um serviço de extração autorizado. O Pen Drive continua disponível na outra área." };
  try {
    const endpoint = new URL(config.endpoint);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error("Invalid resolver configuration");
    const response = await request(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(70000),
      headers: { Accept: "application/json", "Content-Type": "application/json", ...(config.key ? { Authorization: `Api-Key ${config.key}` } : {}) },
      body: JSON.stringify({ url: data.url, downloadMode: data.format === "audio" ? "audio" : "auto", audioFormat: "mp3", audioBitrate: "128", videoQuality: "720", youtubeVideoCodec: "h264", youtubeVideoContainer: "mp4", allowH265: false, alwaysProxy: true, localProcessing: "disabled", filenameStyle: "pretty" }),
    });
    if (!response.ok) {
      const code = await response.text().then((t) => { try { return String(JSON.parse(t)?.error?.code ?? ""); } catch { return ""; } });
      if (code.includes("youtube")) return { file: null, error: "O YouTube bloqueou este servidor de download. Use o Repertório e Pen Drive para músicas do YouTube." };
      if (code.startsWith("error.api.fetch") || code.startsWith("error.api.content")) return { file: null, error: "Não foi possível baixar este link. Ele pode estar privado, removido ou bloqueado pela plataforma." };
    }
    if (!response.ok) return { file: null, error: response.status === 401 || response.status === 403 ? "O serviço de download precisa de acesso autorizado. Confira a configuração antes de tentar novamente." : "O serviço de download está indisponível. Tente novamente mais tarde." };
    const body = await response.text();
    if (body.length > 32000) throw new Error("Oversized provider response");
    return { file: parseResolvedFile(JSON.parse(body), endpoint.origin, data.format), error: null };
  } catch {
    return { file: null, error: "Não foi possível preparar este arquivo. O link pode estar privado, bloqueado ou indisponível. Sua lista do Pen Drive não mudou." };
  }
}
