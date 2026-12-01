import { Mp3Encoder } from "@breezystack/lamejs";

export function encodePcm(channels: Int16Array[], sampleRate: number): Uint8Array {
  const left = channels[0];
  if (!left?.length) throw new Error("Áudio vazio.");
  const right = channels[1];
  const encoder = new Mp3Encoder(right ? 2 : 1, sampleRate, 192);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < left.length; offset += 1152) {
    const chunk = encoder.encodeBuffer(
      left.subarray(offset, offset + 1152),
      right?.subarray(offset, offset + 1152),
    );
    if (chunk.length) chunks.push(new Uint8Array(chunk));
  }
  const end = encoder.flush();
  if (end.length) chunks.push(new Uint8Array(end));
  const result = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
