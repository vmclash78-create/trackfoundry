import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PreviewPlayer } from "@/components/preview-player";
import type { MusicTrack } from "@/lib/music-search";

const youtubeTrack: MusicTrack = {
  id: "youtube:aq-DH4iwviE",
  youtubeId: "aq-DH4iwviE",
  title: "Matuê - 333",
  artist: "30PRAUM",
  album: "",
  fileName: "Matuê - 333.mp3",
  url: "",
  sourceUrl: "https://www.youtube.com/watch?v=aq-DH4iwviE",
  imageUrl: "https://i.ytimg.com/vi/aq-DH4iwviE/hqdefault.jpg",
};

describe("PreviewPlayer continuous playback on collapse", () => {
  it("keeps the same YouTube iframe mounted and does not pause when collapsing to mini-player", () => {
    const onClose = vi.fn();
    render(<PreviewPlayer track={youtubeTrack} onClose={onClose} />);

    const iframeBefore = screen.getByTitle("Prévia de Matuê - 333") as HTMLIFrameElement;
    const postMessageSpy = vi.fn();
    Object.defineProperty(iframeBefore, "contentWindow", {
      configurable: true,
      value: { postMessage: postMessageSpy },
    });

    // Simulate YouTube player reporting playing state
    fireEvent(
      window,
      new MessageEvent("message", {
        origin: "https://www.youtube.com",
        source: iframeBefore.contentWindow,
        data: JSON.stringify({ event: "onStateChange", info: 1 }),
      }),
    );

    expect(screen.getByRole("button", { name: "Pausar prévia" })).toBeInTheDocument();

    // Collapse ("descer o vídeo")
    fireEvent.click(screen.getByRole("button", { name: "Recolher vídeo" }));

    const iframeAfterCollapse = screen.getByTitle("Prévia de Matuê - 333");
    expect(iframeAfterCollapse).toBe(iframeBefore);
    expect(postMessageSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("pauseVideo"),
      expect.anything(),
    );
    expect(screen.getByRole("button", { name: "Pausar prévia" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir vídeo" })).toBeInTheDocument();

    // Expand back up without remounting
    fireEvent.click(screen.getByRole("button", { name: "Expandir vídeo" }));
    expect(screen.getByTitle("Prévia de Matuê - 333")).toBe(iframeBefore);
    expect(screen.getByRole("button", { name: "Recolher vídeo" })).toBeInTheDocument();

    // Explicit pause button still sends pauseVideo
    fireEvent.click(screen.getByRole("button", { name: "Pausar prévia" }));
    expect(postMessageSpy).toHaveBeenCalledWith(
      JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
      "https://www.youtube.com",
    );
  });
});
