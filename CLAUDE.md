# cloudflare-og-image-worker

Open-source OG image generator for Cloudflare Workers. Solves the hard problems: WASM init, font bundling, satori HTML strictness, response streaming.

## What This Is

A ready-to-use solution for generating dynamic Open Graph images (1200x630 PNG) on Cloudflare Workers using Astro SSR + workers-og. Includes 3 templates, a Vite font-bundling plugin, and documented workarounds for every known pitfall.

## Key Files

| File | Purpose |
|------|---------|
| `src/lib/og-card.ts` | Portable renderer (`renderOgCard`) with 3 templates — the heart of the repo |
| `src/lib/og-sign.ts` | `buildOgCardUrl` helper + optional HMAC URL signing (WebCrypto) |
| `src/lib/og-params.ts` | Param types, `TEMPLATE_VERSION` cache-buster, path-encoded URL codec |
| `src/pages/og/card.png.ts` | PRIMARY query-param endpoint (`/og/card.png/?title=...`) |
| `src/pages/og/d/[params]/card.png.ts` | Path-encoded URL variant |
| `src/pages/og/[slug].png.ts` | Slug-based variant (CMS fetch by slug) |
| `src/components/BaseHead.example.astro` | Head wiring example (covers every page) |
| `src/vite-plugin-raw-fonts.ts` | Vite plugin that inlines font files as ArrayBuffers at build time |
| `README.md` | Full setup guide, satori reference, pitfalls table |
| `fonts/` | Place .ttf font files here |

## Reference Material (from friendshiprecession project)

> **Implemented here as of v1.1.0 (2026-06-09): query-param cards for every
> page.** This repo's `src/lib/og-card.ts` + `src/pages/og/card.png.ts` are the
> generic version of the pattern proven on friendshiprecession.com — a CMS-free
> `renderOgCard({title, subtitle})` endpoint that covers every page (not just
> posts) and auto-refreshes social caches on title/meta edits. Background:
> `docs/2026-06-09 Query-Param OG Cards for Astro + Payload Sites.md`. For the
> personalwebsites.org network rollout, read
> `docs/2026-06-09 Network OG Worker Rollout Plan.md`.

These files in the parent project contain battle-tested implementation details:

- **Portable render module (current):** `/Users/nick/Desktop/projects/friendshiprecession/frontend/src/lib/og-card.ts`
- **Query-param route (current):** `/Users/nick/Desktop/projects/friendshiprecession/frontend/src/pages/og/card.png.ts`
- **Legacy slug endpoint:** `/Users/nick/Desktop/projects/friendshiprecession/frontend/src/pages/og/[slug].png.ts`
- **Vite plugin (production):** `/Users/nick/Desktop/projects/friendshiprecession/frontend/astro.config.ts` (lines 9-22)
- **Full internal guide:** `/Users/nick/Desktop/projects/friendshiprecession/docs/2026-03-25 OG Image on Cloudflare Workers Guide.md`
- **OG Image Fix Plan (journey narrative):** `/Users/nick/Desktop/projects/friendshiprecession/docs/2026-03-25 OG Image Fix Plan.md`
- **Review checklist:** `/Users/nick/Desktop/projects/friendshiprecession/docs/2026-03-25 Review Checklist and Cloudflare Setup.md`
- **Wrangler config:** `/Users/nick/Desktop/projects/friendshiprecession/frontend/wrangler.jsonc`

## Stack

- `workers-og` v0.0.27 — wraps satori + resvg-wasm for Cloudflare Workers
- Astro 5 with `@astrojs/cloudflare` adapter
- Custom Vite plugin for build-time font bundling
- Cloudflare Workers with `nodejs_compat` compatibility flag
