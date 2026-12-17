type WorkerEnv = Record<string, unknown>;

let currentWorkerEnv: WorkerEnv | undefined;

/** Set by the Cloudflare entrypoint for the lifetime of the current request. */
export function setWorkerEnv(env: unknown): void {
  currentWorkerEnv = env && typeof env === "object" ? (env as WorkerEnv) : undefined;
}

/** Read a Cloudflare binding, falling back to process.env for local Node development. */
export function getWorkerEnv(name: string): string | undefined {
  const value = currentWorkerEnv?.[name];
  if (typeof value === "string" && value.length > 0) return value;

  if (typeof process !== "undefined" && typeof process.env?.[name] === "string") {
    return process.env[name];
  }

  return undefined;
}
