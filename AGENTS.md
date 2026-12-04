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
- YouTube search and link metadata run on the server (youtube.functions.ts: YouTube search endpoint + oEmbed); why: browsers get CORS/403 from public instances. Audio resolution still uses the Invidious adapter in the browser.
- Selected tracks are one independent list (search, links, uploads); Pen Drive settings apply live to all selected tracks with no apply step.
- Typography families use global CSS tokens loaded in the root head; motion uses only transform/opacity with reduced-motion support; why: consistent presentation without layout animation or font-loading drift.
- Public music APIs run directly in the browser with CORS; why: no private keys or server processing are needed, and API/CORS availability must fail honestly without silently substituting another catalog.
- Download modes use music-metadata to retain the original title and cover when untouched, with fflate ZIPs for multi-selection; why: ID3Writer replaces tags and browsers may block multiple separate downloads.
- Export orchestration lives in src/lib/downloads.ts; quick mode preserves source bytes, customized mode uses an applied batch snapshot, and individual downloads are paced to avoid browser bursts.
- YouTube integration uses a typed Invidious adapter with official-directory discovery, bounded requests and documented-instance fallbacks; why: volunteer APIs change availability and successful metadata does not guarantee accessible audio. Future private credentials remain server-side.
- YouTube streams are resolved immediately before export and encoded to MP3 via Web Audio and a LAME web worker; why: expiring AAC/Opus URLs are not MP3s, and audio encoding must not block the interface or depend on Node/ffmpeg server processes. Existing MP3 quick exports remain untouched.
- Local MP3 metadata and previews are read in the browser; object URLs are revoked on unmount to avoid leaking resources.
- Previews share one route-owned fixed player using visible official YouTube embeds or native local audio; why: preview playback must not download through public Invidious instances or hide the official video.
- DJ curation runs only on explicit generation through a bounded server function and Gateway SDK structured streaming; validate an exact ID permutation and apply only after review, because suggestions must never add, drop or overwrite changed selections. Public generation has best-effort isolate-local throttling, not a durable spending quota.
