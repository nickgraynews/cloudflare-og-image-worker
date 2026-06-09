# Changelog

## 1.1.0 — 2026-06-09

The query-param pattern (proven in production on friendshiprecession.com) is now the primary endpoint. The renderer is a pure function of the URL, so every page gets a card and title edits bust CDN + social caches automatically.

### Added
- `src/lib/og-card.ts` — portable renderer (`renderOgCard`), extracted from the old endpoint. Same 3 templates (minimal/grid/dark). Renders a title-only retry card inline on 0-byte failures instead of redirecting.
- `src/pages/og/card.png.ts` — primary query-param endpoint (`/og/card.png/?title=...&subtitle=...&template=...`).
- `src/lib/og-sign.ts` — optional HMAC URL signing (WebCrypto). Activates when the `OG_SIGNING_SECRET` Worker secret is set; includes the `buildOgCardUrl` helper for head components.
- `src/lib/og-params.ts` — shared param types, `TEMPLATE_VERSION` cache-busting constant, and Cloudinary-style path codec.
- `src/pages/og/d/[params]/card.png.ts` — path-encoded URL variant for CDNs that mistreat query strings.
- `src/components/BaseHead.example.astro` — head wiring example covering every page by default.
- `src/env.d.ts` — `*.ttf` module declaration (replaces the `@ts-ignore` on font imports).
- Repo DX: `tsconfig.json` + `npm run typecheck`, `.editorconfig`, `observability` block in `wrangler.example.jsonc`.

### Changed
- `src/og-image.ts` → moved to `src/pages/og/[slug].png.ts` (the slug-based pattern is now a documented variant) with rendering delegated to `src/lib/og-card.ts`.
- `cleanText` now decodes ALL numeric HTML entities (`&#NNNN;` / `&#xHHHH;`) plus `&quot;`, `&apos;`, `&nbsp;` — not just a fixed list.
- Title/subtitle truncation is surrogate-safe (emoji no longer get cut in half).
- Unknown slugs render a site-title card inline instead of 302-ing to a static file that may not exist.

## 1.0.0 — 2026-03-29

Initial release: slug-based OG image endpoint for Astro on Cloudflare Workers, 3 templates, rawFonts Vite plugin, satori pitfalls documentation.
