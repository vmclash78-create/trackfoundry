# TrackFoundry — Prepare Your Sound.

A Source Foundry Product. Search YouTube through public Invidious APIs, import multiple video links, or add local MP3s. Export tracks individually or as a ZIP, with optional DJ/recorder prefixes, track numbering and embedded cover art.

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
