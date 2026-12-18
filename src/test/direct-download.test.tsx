import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DirectDownload } from "@/components/direct-download";
import { IosShortcutGuide } from "@/components/ios-shortcut-guide";
import { DEFAULT_IOS_SHORTCUT_URL, getOfficialIosShortcutUrl } from "@/lib/ios-shortcut";

const serverResolveMock = vi.fn();
const serverPreviewMock = vi.fn();
const serverProxyMock = vi.fn();

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/direct-media.functions", () => ({
  resolveDirectMediaFn: (...args: unknown[]) => serverResolveMock(...args),
  previewDirectMediaFn: (...args: unknown[]) => serverPreviewMock(...args),
  proxyMediaBlobFn: (...args: unknown[]) => serverProxyMock(...args),
}));

function renderDownload() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><DirectDownload /></QueryClientProvider>);
}

describe("DirectDownload", () => {
  beforeEach(() => {
    serverResolveMock.mockReset();
    serverPreviewMock.mockResolvedValue({ preview: null });
    serverProxyMock.mockResolvedValue(null);
    vi.restoreAllMocks();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:https://trackfoundry.pages.dev/media");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  it("uses the server resolver and exposes a playable resolved file", async () => {
    serverResolveMock.mockResolvedValue({ file: { url: "https://cdn.example/reel.mp4", filename: "reel.mp4" }, files: [{ url: "https://cdn.example/reel.mp4", filename: "reel.mp4", kind: "video" }], error: null });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1]), { headers: { "Content-Type": "video/mp4" } }));
    renderDownload();
    fireEvent.change(screen.getByLabelText("Link do vídeo"), { target: { value: "https://www.instagram.com/reel/DgurgfKO7I0/" } });
    await waitFor(() => expect(screen.getByRole("link", { name: /Baixar reel\.mp4/i })).toHaveAttribute("href", "blob:https://trackfoundry.pages.dev/media"));
    expect(serverResolveMock).toHaveBeenCalledWith({ data: { url: "https://www.instagram.com/reel/DgurgfKO7I0/", format: "video" } });
  });

  it("renders every safe item returned for a photo carousel", async () => {
    serverResolveMock.mockResolvedValue({ file: { url: "https://cdn.example/p1.jpg", filename: "p1.jpg" }, files: [{ url: "https://cdn.example/p1.jpg", filename: "p1.jpg", kind: "photo" }, { url: "https://cdn.example/p2.jpg", filename: "p2.jpg", kind: "photo" }], error: null });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1]), { headers: { "Content-Type": "image/jpeg" } }));
    renderDownload();
    fireEvent.change(screen.getByLabelText("Link do vídeo"), { target: { value: "https://www.instagram.com/p/AbCdEf123/" } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Baixar todos os 2 arquivos/i })).toBeInTheDocument());
  });

  it("renders the signed iCloud install link and direct launch only after publication", () => {
    const { rerender } = render(<IosShortcutGuide shortcutUrl={null} />);
    expect(screen.getByRole("button", { name: /Instalar no iPhone/i })).toBeDisabled();
    expect(screen.getByText(/escolha TrackFoundry no menu Compartilhar/i)).toBeInTheDocument();
    expect(screen.getByText(/downloadUrl/)).toBeInTheDocument();
    rerender(<IosShortcutGuide shortcutUrl="https://www.icloud.com/shortcuts/9b2c8e1d4a7f41e8b3c2d9a0f1234567" />);
    expect(screen.getByRole("link", { name: /Instalar no iPhone/i })).toHaveAttribute("href", "https://www.icloud.com/shortcuts/9b2c8e1d4a7f41e8b3c2d9a0f1234567");
    expect(screen.getByRole("link", { name: /Executar o atalho TrackFoundry/i })).toHaveAttribute("href", "shortcuts://run-shortcut?name=TrackFoundry");
  });

  it("uses the published iCloud link when no shortcut URL is configured", () => {
    vi.stubEnv("VITE_IOS_SHORTCUT_URL", "");
    try {
      expect(getOfficialIosShortcutUrl()).toBe(DEFAULT_IOS_SHORTCUT_URL);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
