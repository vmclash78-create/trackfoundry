import { encodePcm } from "@/lib/mp3-codec";

self.addEventListener(
  "message",
  (event: MessageEvent<{ channels: Int16Array[]; sampleRate: number }>) => {
    try {
      const bytes = encodePcm(event.data.channels, event.data.sampleRate);
      self.postMessage({ bytes }, { transfer: [bytes.buffer] });
    } catch {
      self.postMessage({ error: "Não foi possível converter o áudio para MP3." });
    }
  },
);
