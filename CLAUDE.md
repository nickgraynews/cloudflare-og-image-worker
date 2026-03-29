# cloudflare-og-image-worker

Open-source OG image generator for Cloudflare Workers. Solves the hard problems: WASM init, font bundling, satori HTML strictness, response streaming.

## What This Is

A ready-to-use solution for generating dynamic Open Graph images (1200x630 PNG) on Cloudflare Workers using Astro SSR + workers-og. Includes 3 templates, a Vite font-bundling plugin, and documented workarounds for every known pitfall.

## Key Files

| File | Purpose |
|------|---------|
| `src/og-image.ts` | Main OG image endpoint (Astro APIRoute) with 3 templates |
| `src/vite-plugin-raw-fonts.ts` | Vite plugin that inlines font files as ArrayBuffers at build time |
| `README.md` | Full setup guide, satori reference, pitfalls table |
| `fonts/` | Place .ttf font files here |

## Reference Material (from friendshiprecession project)

These files in the parent project contain battle-tested implementation details:

- **Working production code:** `/Users/nick/Desktop/projects/friendshiprecession/frontend/src/pages/og/[slug].png.ts`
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
