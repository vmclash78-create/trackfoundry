<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->
# AGENTS

- ID3 tagging (prefix, cover) runs in the browser via browser-id3-writer in src/lib/tagger.ts; why: no server audio processing needed and Workers cannot run ffmpeg.
- Internet Archive search, metadata and MP3 fetching run directly in the browser with CORS; why: this public downloadable catalog needs neither private keys nor server processing. YouTube links still require a separate conversion provider.
- Download modes use music-metadata to retain the original title and cover when untouched, with fflate ZIPs for multi-selection; why: ID3Writer replaces tags and browsers may block multiple separate downloads.
- Export orchestration lives in src/lib/downloads.ts; quick mode preserves source bytes, customized mode uses an applied batch snapshot, and individual downloads are paced to avoid browser bursts.
- YouTube integration is isolated behind the typed adapter in src/lib/music-catalog.ts; keep it unavailable until a real provider is connected and keep future private credentials server-side.
- Local MP3 metadata and previews are read in the browser; object URLs are revoked on unmount to avoid leaking resources.
