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

  it("calls Cobalt directly from the browser first and triggers download without hitting server fallback", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "redirect",
          url: "https://cdn.example.com/reel.mp4",
          filename: "reel.mp4",
        }),
        { status: 200 },
      ),
    );
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    renderDirectDownload();

    fireEvent.change(screen.getByLabelText("Link do vídeo"), {
      target: { value: "https://www.instagram.com/reel/abc_123/?igsh=test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Preparar vídeo MP4/i }));

    await waitFor(() => {
      expect(screen.getByText("reel.mp4")).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(serverResolveMock).not.toHaveBeenCalled();
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    const saveLink = screen.getByRole("link", { name: /Salvar arquivo/i });
    expect(saveLink).toHaveAttribute("href", "https://cdn.example.com/reel.mp4");
  });

  it("falls back to resolveDirectMediaFn when direct browser fetch fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network error"));
    serverResolveMock.mockResolvedValue({
      file: {
        url: "https://trackfoundry-cobalt.onrender.com/tunnel?id=99",
        filename: "fallback.mp3",
      },
      error: null,
    });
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
  });
});
