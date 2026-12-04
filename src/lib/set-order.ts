import { z } from "zod";

export const setBriefSchema = z.object({
  mood: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(600),
  tracks: z.array(z.object({
    id: z.string().min(1).max(300),
    title: z.string().min(1).max(500),
    duration: z.number().finite().nonnegative().nullable(),
  })).min(2).max(100),
}).refine((brief) => new Set(brief.tracks.map((track) => track.id)).size === brief.tracks.length, "Faixas duplicadas");

export const setSuggestionSchema = z.object({
  order: z.array(z.string()),
  explanation: z.string().min(1).max(2000),
});
export type SetSuggestion = z.infer<typeof setSuggestionSchema>;

export function validateSetOrder(ids: string[], order: string[]) {
  if (ids.length !== order.length || new Set(order).size !== ids.length || order.some((id) => !ids.includes(id))) {
    throw new Error("A sugestão não corresponde às faixas selecionadas. Sua lista foi preservada.");
  }
  return order;
}

export function reorderSet<T extends { id: string }>(tracks: T[], order: string[]): T[] {
  validateSetOrder(tracks.map((track) => track.id), order);
  return order.map((id) => {
    const track = tracks.find((item) => item.id === id);
    if (!track) throw new Error("Faixa indisponível");
    return track;
  });
}