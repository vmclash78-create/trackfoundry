import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DirectDownload } from "@/components/direct-download";

const serverResolveMock = vi.fn();
const serverPreviewMock = vi.fn();

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/direct-media.functions", () => ({
  resolveDirectMediaFn: (...args: unknown[]) => serverResolveMock(...args),
  previewDirectMediaFn: (...args: unknown[]) => serverPreviewMock(...args),
}));

function renderDirectDownload() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <DirectDownload />
    </QueryClientProvider>,
  );
}

describe("DirectDownload auto-prepare on paste and format switch", () => {
  beforeEach(() => {
    serverResolveMock.mockReset();
    serverPreviewMock.mockReset();
    serverPreviewMock.mockResolvedValue({ preview: null });
    vi.restoreAllMocks();
  });

  it("auto-prepares playable video preview and download button as soon as a valid link is pasted", async () => {
    serverPreviewMock.mockResolvedValue({
      preview: {
        platform: "Instagram",
        title: "Reel de teste",
        author: "falabrasil",
        thumbnail: "https://cdn.instagram.com/thumb.jpg",
      },
    });
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "redirect",
            url: "https://scontent.cdninstagram.com/reel.mp4",
            filename: "instagram_DgurgfKO7I0.mp4",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0, 1, 2, 3]), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        }),
      );

    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.instagram.com/reel/DgurgfKO7I0/?igsh=test" },
    });

    await waitFor(() => {
      const link = screen.getByRole("link", { name: /Baixar instagram_DgurgfKO7I0\.mp4/i });
      expect(link).toHaveAttribute("href", "blob:https://trackfoundry.pages.dev/fake-mp4-blob");
      expect(link).toHaveAttribute("download", "instagram_DgurgfKO7I0.mp4");
      expect(link).not.toHaveAttribute("target");
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(serverResolveMock).not.toHaveBeenCalled();
    expect(anchorClickSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Preparar/i })).not.toBeInTheDocument();

    const videos = document.querySelectorAll("video");
    expect(videos).toHaveLength(1);
    expect(videos[0]).toHaveAttribute("src", "blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    expect(videos[0]).toHaveAttribute("poster", "https://cdn.instagram.com/thumb.jpg");
  });

  it("auto-prepares MP3 on format switch and falls back to server function if direct fetch fails", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "redirect",
            url: "https://scontent.cdninstagram.com/reel.mp4",
            filename: "reel.mp4",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0, 1]), { status: 200, headers: { "Content-Type": "video/mp4" } }),
      )
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([4, 5, 6]), {
          status: 200,
          headers: { "Content-Type": "audio/mpeg" },
        }),
      );
    serverResolveMock.mockResolvedValue({
      file: {
        url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=99",
        filename: "tiktok_123_audio.mp3",
      },
      error: null,
    });

    vi.spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:https://trackfoundry.pages.dev/fake-mp4")
      .mockReturnValueOnce("blob:https://trackfoundry.pages.dev/fake-mp3");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.tiktok.com/@creator/video/123456789" },
    });

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Baixar reel\.mp4/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Áudio MP3/i }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Baixar tiktok_123_audio\.mp3/i })).toHaveAttribute(
        "href",
        "blob:https://trackfoundry.pages.dev/fake-mp3",
      );
    });

    expect(serverResolveMock).toHaveBeenCalledWith({
      data: {
        url: "https://www.tiktok.com/@creator/video/123456789",
        format: "audio",
      },
    });
    const audios = document.querySelectorAll("audio");
    expect(audios).toHaveLength(1);
    expect(audios[0]).toHaveAttribute("src", "blob:https://trackfoundry.pages.dev/fake-mp3");
  });
});
