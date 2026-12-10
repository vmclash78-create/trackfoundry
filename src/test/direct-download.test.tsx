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

  it("downloads resolved MP4 as a local blob URL without opening a secondary tab or duplicate preview", async () => {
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

    const clickedAnchors: Array<{ href: string; target: string; download: string }> = [];
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clickedAnchors.push({ href: this.href, target: this.target, download: this.download });
    });

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.instagram.com/reel/abc_123/?igsh=test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Preparar vídeo MP4/i }));

    await waitFor(() => {
      expect(screen.getByText("reel.mp4")).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(serverResolveMock).not.toHaveBeenCalled();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(clickedAnchors[0]).toEqual({
      href: "blob:https://trackfoundry.pages.dev/fake-mp4-blob",
      target: "",
      download: "reel.mp4",
    });

    const saveLink = screen.getByRole("link", { name: /Salvar arquivo/i });
    expect(saveLink).toHaveAttribute("href", "blob:https://trackfoundry.pages.dev/fake-mp4-blob");
    expect(saveLink).not.toHaveAttribute("target");
    expect(document.querySelector("video")).toBeNull();
    expect(document.querySelector("audio")).toBeNull();
  });

  it("falls back to resolveDirectMediaFn when direct browser fetch fails and converts tunnel response to blob", async () => {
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
      expect(screen.getByText("fallback.mp3")).toBeInTheDocument();
    });

    expect(serverResolveMock).toHaveBeenCalledWith({
      data: {
        url: "https://www.tiktok.com/@creator/video/123456789",
        format: "audio",
      },
    });
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /Salvar arquivo/i })).toHaveAttribute(
      "href",
      "blob:https://trackfoundry.pages.dev/fake-mp3-blob",
    );
    expect(document.querySelector("audio")).toBeNull();
  });
});
