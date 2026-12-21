# TrackFoundry — Prepare Your Sound.

A Source Foundry Product. Search YouTube through public Invidious APIs, import multiple video links, or add local MP3s. Export tracks individually or as a ZIP, with optional DJ/recorder prefixes, track numbering and embedded cover art.

## Instagram Stories service (Cloudflare-only configuration)

The Instagram Stories extractor runs as a separate service on Render. Its connection credentials are read exclusively from the Cloudflare Worker runtime bindings; this integration does not read Lovable project secrets or Node `process.env`.

Configure these entries in the Cloudflare dashboard under the `trackfoundry` Worker → Settings → Variables and Secrets → **Runtime variables and secrets** for the Production environment:

- `INSTAGRAM_STORY_API_URL` (Variable): the HTTPS base URL of the deployed Stories service, without a trailing slash.
- `INSTAGRAM_STORY_API_KEY` (Secret): the same key configured as `STORY_API_KEY` on the Render Stories service.

The Worker entrypoint passes its runtime environment directly to the shortcut and Stories resolvers. After changing runtime bindings or deploying code, publish a new Worker deployment before testing.

## Independent direct downloads (integration pending)

The separate Download direto area validates YouTube, TikTok and Instagram video links and requests MP3 or MP4 without modifying the Pen Drive list. It uses an authorized Cobalt-compatible instance, never the protected public Cobalt service without permission.

Configure `MEDIA_RESOLVER_URL` with an HTTPS endpoint of an authorized Cobalt-compatible resolver and, when required, `MEDIA_RESOLVER_KEY` in Project Settings → Secrets. The application resolves media only on the server; the resolver URL and its key are never shipped to the browser. `DIRECT_RESOLVER_URL` is accepted only as a migration fallback, and `MEDIA_RESOLVER_URL` wins when both exist. No provider is currently configured, so live social download is intentionally unavailable until an authorized resolver is supplied. The resolver must support `alwaysProxy`, server-side processing, MP3/MP4 outputs and `/tunnel` URLs on its own origin. Public/private account restrictions and service availability still apply.

`GET /api/status` reports whether a resolver is configured and reachable without exposing its hostname, key, or internal errors.

The existing Pen Drive area and selected tracks remain mounted when switching tools. DJ AI ordering has been removed. The compact preview expands the official YouTube player only on request; collapsing unmounts the video and stops it rather than playing an invisible embed.

Verification in this update: 37 automated tests passed; mobile and desktop views, independent tool switching, explicit missing-provider errors, a real YouTube link import, preview expand/collapse and an actual local MP3 download were exercised. YouTube playback and live social audio/video downloads were not confirmed.

## YouTube availability

Public instances are volunteer-operated and may disable their API, reject requests or omit browser CORS support. TrackFoundry discovers API/CORS-capable instances from the official directory, then retries documented instances automatically. If every instance fails, it reports the outage instead of displaying invented results or switching catalogs. The requested recent release cannot be guaranteed while those APIs are blocked.

YouTube audio, when accessible, is decoded in the browser and encoded as genuine 192 kbps MP3 in a web worker. This does not improve the source quality. Original video title/channel and available thumbnail are embedded before optional customization. Local MP3 quick exports preserve the source bytes. Download only content you are authorized to use.

Verification: 29 automated tests cover fallback, metadata mapping, partial link import, cancellation, audio fallback, actual MP3 encoding and existing export policies. Live local MP3 exports were checked for unchanged bytes, ZIP numbering, prefix and embedded PNG cover. Live public YouTube search/import attempts were blocked by the external instances; no successful live YouTube audio download is claimed.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
