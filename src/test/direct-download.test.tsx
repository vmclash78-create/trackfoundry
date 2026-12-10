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

describe("DirectDownload client resolution and fallback", () => {
  beforeEach(() => {
    serverResolveMock.mockReset();
    serverPreviewMock.mockReset();
    serverPreviewMock.mockResolvedValue({ preview: null });
    vi.restoreAllMocks();
  });

  it("prepares MP4 into a single playable preview card and hides the prepare button until reset", async () => {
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
            filename: "reel.mp4",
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

    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.instagram.com/reel/abc_123/?igsh=test" },
    });

    await waitFor(() => {
      expect(screen.getByText("Reel de teste")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Preparar vídeo MP4/i }));

    await waitFor(() => {
      expect(screen.getByText("reel.mp4")).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(serverResolveMock).not.toHaveBeenCalled();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    // Does not auto-download until the user clicks "Salvar arquivo"
    expect(anchorClickSpy).not.toHaveBeenCalled();
    // Hides "Preparar vídeo MP4" button once prepared
    expect(screen.queryByRole("button", { name: /Preparar vídeo MP4/i })).not.toBeInTheDocument();

    // Single preview card upgrades to playable <video> with poster (no duplicate preview)
    const videos = document.querySelectorAll("video");
    expect(videos).toHaveLength(1);
    expect(videos[0]).toHaveAttribute("src", "blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    expect(videos[0]).toHaveAttribute("poster", "https://cdn.instagram.com/thumb.jpg");
    expect(document.querySelectorAll("img")).toHaveLength(0);

    const saveLink = screen.getByRole("link", { name: /Salvar arquivo/i });
    expect(saveLink).toHaveAttribute("href", "blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    expect(saveLink).toHaveAttribute("download", "reel.mp4");
    expect(saveLink).not.toHaveAttribute("target");

    // Switching format resets prepared state and brings back the Prepare button
    fireEvent.click(screen.getByRole("button", { name: /Áudio MP3/i }));
    expect(screen.getByRole("button", { name: /Preparar áudio MP3/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Salvar arquivo/i })).not.toBeInTheDocument();
  });

  it("falls back to resolveDirectMediaFn when direct browser fetch fails and renders playable audio preview", async () => {
    vi.spyOn(globalThis, "fetch")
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
        filename: "fallback.mp3",
      },
      error: null,
    });

    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:https://trackfoundry.pages.dev/fake-mp3-blob");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.tiktok.com/@creator/video/123456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Áudio MP3/i }));
    fireEvent.click(screen.getByRole("button", { name: /Preparar áudio MP3/i }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Salvar arquivo/i })).toBeInTheDocument();
      expect(screen.getByText("fallback.mp3")).toBeInTheDocument();
    });

    expect(serverResolveMock).toHaveBeenCalledWith({
      data: {
        url: "https://www.tiktok.com/@creator/video/123456789",
        format: "audio",
      },
    });
    expect(anchorClickSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Preparar áudio MP3/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Salvar arquivo/i })).toHaveAttribute(
      "href",
      "blob:https://trackfoundry.pages.dev/fake-mp3-blob",
    );
    const audios = document.querySelectorAll("audio");
    expect(audios).toHaveLength(1);
    expect(audios[0]).toHaveAttribute("src", "blob:https://trackfoundry.pages.dev/fake-mp3-blob");
  });
});
