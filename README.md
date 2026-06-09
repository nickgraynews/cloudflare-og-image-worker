# cloudflare-og-image-worker

Generate beautiful, dynamic Open Graph images on Cloudflare Workers. No Puppeteer, no external services, no runtime font fetching. Just a Worker that returns PNGs.

Built for **Astro + Cloudflare Workers**, but the core patterns work with any framework on Workers.

**What this solves:** OG image generation on Cloudflare Workers is hard. WASM modules must be statically imported. Fonts can't be fetched at runtime. Satori's HTML subset has undocumented rules. Response streaming breaks on Workers. This repo packages all the fixes.

**How it works:** the card endpoint is a pure function of the URL —

```
/og/card.png/?title=Hello%20World&subtitle=A%20short%20description&template=dark
```

Every page already knows its own `<title>` and meta description at render time, so it builds that URL itself (one change in your head component). That means:

- **Every page gets a real card** — posts, homepage, category pages, about — with no per-page wiring.
- **Edits auto-refresh.** The title is *in* the URL, so changing a title changes the `og:image` URL, which busts the CDN cache and makes Facebook/LinkedIn/Slack/iMessage refetch. No manual re-scraping.
- **No CMS coupling.** The renderer never fetches content; it works with any stack.

## Quick Start

### 1. Install workers-og

```bash
pnpm add workers-og
```

That's it. `workers-og` bundles satori + resvg-wasm. You don't need to install them separately.

### 2. Add Fonts

This repo includes [Inter](https://rsms.me/inter/) (Bold and Regular) in `fonts/`. You can use them as-is or replace them with your own.

**To use different fonts:** drop any `.ttf` file into `fonts/` and update the imports in `src/lib/og-card.ts`.

Only `.ttf` files work. Satori does not support `.otf`, `.woff`, or `.woff2`.

**Where to find fonts:**
- [Google Fonts](https://fonts.google.com) — free, open-source. Click a font → "Download family" → use the `.ttf` files from the zip. Or use the curl trick below.
- [Font Squirrel](https://www.fontsquirrel.com) — curated free fonts with TTF downloads.
- [fonts.bunny.net](https://fonts.bunny.net) — privacy-friendly Google Fonts mirror.

```bash
# Download from Google Fonts (they serve woff2 by default; this gets TTF):
curl -sH "User-Agent: Mozilla/5.0" \
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap" \
  | grep -o 'url([^)]*)'

# Download using the URLs from above
curl -sL -o fonts/Inter-Bold.ttf "THE_URL_FROM_ABOVE"
curl -sL -o fonts/Inter-Regular.ttf "THE_URL_FROM_ABOVE"

# Verify it's a real font (should be 30KB+)
file fonts/Inter-Bold.ttf
# Expected: "TrueType Font data, 17 tables, ..."
# If it says "HTML document" — you downloaded an error page
```

**A note on the Workers free plan:** the free plan's bundle limit (3MB compressed) is no problem — workers-og plus two fonts is ~1MB. The tighter constraint is the free plan's **10ms CPU limit per request**: a satori render costs more than that, and Cloudflare only tolerates *infrequent* overages. In practice this works fine for low-traffic sites because the cache headers mean each unique card renders once per week — but if your cards render often (high traffic, many pages, frequent edits), expect terminated requests on free. The Workers Paid plan ($5/mo, 30s CPU) removes the issue entirely.

**Font sizing tips:**
- Each font adds ~200-400KB to your Worker bundle. Two fonts is typical.
- Cloudflare Workers free plan allows 3MB compressed. Two fonts + workers-og fits fine.
- If you need many weights, consider a [variable font](https://fonts.google.com/?vfonly=true) (one file, all weights).
- Check your bundle size: `npx wrangler deploy --dry-run --outdir bundled/`

### 3. Add the Vite Plugin

Copy `src/vite-plugin-raw-fonts.ts` into your project. Register it in your Astro/Vite config:

```typescript
// astro.config.ts
import { rawFonts } from "./src/vite-plugin-raw-fonts";

export default defineConfig({
  vite: {
    plugins: [rawFonts([".ttf"])],
    assetsInclude: ["**/*.ttf"],
  },
});
```

This reads font files during the Vite build (Node.js) and inlines them as `Uint8Array` ArrayBuffers in the Worker bundle.

### 4. Copy the Endpoint Files

Copy these into your Astro project (same paths):

```
src/lib/og-card.ts          # the renderer + 3 templates — customize SITE_TITLE, fonts, colors
src/lib/og-params.ts        # param types + URL codecs
src/lib/og-sign.ts          # buildOgCardUrl helper + optional HMAC signing
src/pages/og/card.png.ts    # the endpoint
```

Also merge the `*.ttf` module declaration from `src/env.d.ts` into your project's `env.d.ts` (it types the font imports).

### 5. Wire Up the Meta Tag

In your head component (see `src/components/BaseHead.example.astro` for a full example):

```astro
---
import { buildOgCardUrl } from "../lib/og-sign";

const { title, description, ogImage } = Astro.props;
const cardURL = await buildOgCardUrl({ title, subtitle: description });
const socialImageURL = new URL(ogImage ?? cardURL, Astro.url).href;
---
<meta property="og:image" content={socialImageURL} />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content={socialImageURL} />
```

That one default covers every page. For blog posts, pass the post's title/excerpt to the same helper from your article layout.

### 6. Add nodejs_compat to Wrangler

```jsonc
// wrangler.jsonc
{
  "compatibility_flags": ["nodejs_compat", "disable_nodejs_process_v2"]
}
```

See `wrangler.example.jsonc` for a full example (including the recommended `observability` block).

## Templates

Three built-in templates. Select with `?template=minimal` (or `grid`, `dark`). Invalid values fall back to `minimal`.

### Minimal
Clean white background, huge title, optional subtitle. Inspired by [shadcn/ui](https://ui.shadcn.com) and [Nextra](https://nextra.site).

### Grid
Cream background with subtle grid lines, huge title, italic subtitle. The style used on [friendshiprecession.com](https://friendshiprecession.com).

### Dark
Dark navy background, white text, blue accent line, optional site name (`?siteName=...`). Inspired by [Linear](https://linear.app) and [GitHub](https://github.com) repo cards.

### Writing Your Own Template

Templates are functions that return HTML strings. Follow these satori rules:

```typescript
function myTemplate(data: TemplateData): string {
  // Return a single continuous HTML string — no line breaks between elements
  return `<div style="display: flex; width: 1200px; height: 630px; background: #000; padding: 80px;"><div style="display: flex; font-size: 72px; color: #fff; font-family: Inter, sans-serif;">${data.title}</div></div>`;
}
```

Add your template to the `templates` map in `src/lib/og-card.ts` and it becomes selectable via `?template=yourname`. When you change a template's look, bump `TEMPLATE_VERSION` in `src/lib/og-params.ts` — it's part of every generated URL, so bumping it busts the CDN **and** social platform caches for every card at once.

## Optional: URL Signing (abuse protection)

An unsigned card endpoint is an open image generator — anyone can render arbitrary text with your Worker (cache pollution, junk render CPU, offensive content on your domain). Signing makes card URLs tamper-proof, and it's one secret away:

```bash
npx wrangler secret put OG_SIGNING_SECRET
# For local dev: echo 'OG_SIGNING_SECRET=dev-secret' >> .dev.vars  (gitignored)
```

That's the whole switch. `buildOgCardUrl` reads the secret from `Astro.locals.runtime.env` (pass it as shown in `BaseHead.example.astro`) and appends `&sig=...`; the endpoint rejects unsigned or tampered URLs with a 404 once the secret exists. No secret = signing disabled, everything renders unsigned.

Notes:
- Never put the secret in `wrangler.jsonc` `vars` — config files get committed.
- Signing uses WebCrypto (HMAC-SHA-256), so the same code runs on Workers, Node 20+, and any edge runtime.
- Local dev needs `platformProxy: { enabled: true }` in your Cloudflare adapter config so `.dev.vars` reaches `locals.runtime.env`.

## Optional: Path-Encoded URLs

Some CDN configurations strip or ignore query strings. For those, the same endpoint logic is available with params encoded in the path (Cloudinary style):

```
/og/d/template_dark,title_Hello%20World,v_1/card.png/
```

Copy `src/pages/og/d/[params]/card.png.ts` and build URLs with `buildOgCardUrl(params, { style: "path" })`. Same renderer, same signing; only the URL shape differs. Cloudflare's own CDN handles query strings fine — you likely only need this behind other CDNs or aggressive proxy layers.

## Variant: Slug-Based Endpoint

The original pattern: `og:image` points at `/og/<slug>.png/` and the endpoint fetches the post's title/excerpt by slug. Prefer the query-param endpoint for new setups — it covers every page (not just posts) and auto-refreshes caches on edits. Use the slug variant when the text can't live in the URL (e.g. your meta tags are generated by a system that only knows the slug), or keep it alongside as an alias so card URLs shared before a switch don't break.

Copy `src/pages/og/[slug].png.ts` and pick a data source inside it:

- **Option A: Astro Content Collections** — reads title/description from your Markdown frontmatter. Works out of the box with `src/content/`.
- **Option B: CMS REST API** — commented-out example for WordPress, Payload, Strapi, or any REST API. Uncomment and delete Option A.

Unknown slugs render a site-title card inline (no redirect) — see the pitfalls table for why.

## Satori HTML/CSS Reference

Satori renders a subset of HTML/CSS to SVG. Here's what works on Cloudflare Workers.

### Supported
- `display: flex` with all flexbox properties
- `position: absolute` / `relative`
- `background-color`, `background-image` with `linear-gradient()` and `radial-gradient()`
- `background-size`, `background-position`
- `border`, `border-radius`
- All text properties: `font-size`, `font-weight`, `font-style`, `letter-spacing`, `line-height`
- `color`, `opacity`
- `padding`, `margin`
- `width`, `height`, `max-width`, `max-height`
- `overflow: hidden`
- `text-transform`
- `<img>` with `src` (URLs or data URIs)

### Not Supported
- `display: grid` or `display: block`
- CSS `@font-face` (pass fonts via the `fonts` option instead)
- `box-shadow`, `text-shadow`
- `transform`, `animation`
- `::before`, `::after` pseudo-elements
- Inline `<svg>` elements (use `<img src="data:image/svg+xml,...">` instead)
- HTML entities like `&#9829;` (use literal Unicode: `♥`)

### Critical Rules

1. **Every `<div>` with 2+ children must have `display: flex`**. Without it, satori throws `Expected <div> to have explicit "display: flex"`.

2. **No whitespace between elements**. Newlines and spaces between tags create text nodes that satori counts as children. Write HTML as one continuous string.

3. **Font names must match exactly**. The `font-family` in your CSS must match the `name` in the `fonts[]` array passed to `ImageResponse`.

4. **No HTML entities**. Satori renders `&#8230;` as literal text. The renderer's `cleanText` decodes numeric and common named entities for you — but text you hardcode in templates should use real Unicode characters.

## Adding SVG Icons

Satori can't render inline `<svg>` elements. Encode them as data URIs:

```typescript
const icon = `data:image/svg+xml,${encodeURIComponent(
  '<svg width="120" height="120" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">' +
  '<circle cx="60" cy="60" r="50" fill="#3b82f6" fill-opacity="0.1"/>' +
  '</svg>'
)}`;

// In your HTML template:
`<img src="${icon}" width="120" height="120" />`
```

## Common Pitfalls

| Problem | Symptom | Fix |
|---------|---------|-----|
| No font data passed | Valid PNG but no visible text | Pass fonts in the `fonts[]` array with ArrayBuffer data |
| Whitespace in HTML | `Expected <div> to have explicit "display: flex"` | Remove all newlines/spaces between elements |
| HTML entities in text | `&#8230;` appears as literal text | Decode to Unicode (the renderer's `cleanText` does this) |
| `response.body` piped to new Response | 200 status but 0 bytes downloaded | Use `await response.arrayBuffer()` then `new Response(pngBuffer)` |
| 302 redirect as the failure path | Broken previews when the static fallback doesn't exist; some scrapers mishandle redirects | Render a site-title card inline on failure; keep 302 only as the catastrophic last resort |
| Font file too small (<5KB) | You downloaded an error page, not a font | Verify with `file font.ttf` — should say "TrueType Font data" |
| Fonts in `public/` fetched at runtime | Empty response or infinite recursion | Bundle via Vite plugin, not runtime fetch |
| Google Fonts returns woff2 | Satori can't read the font | Add `User-Agent: Mozilla/5.0` header when fetching CSS |
| `@cf-wasm/og` GoogleFont class | Text never renders on Workers | Use `workers-og` with bundled fonts instead |
| Missing `nodejs_compat` flag | WASM initialization fails | Add `"nodejs_compat"` to wrangler.jsonc `compatibility_flags` |
| Trailing-slash redirects eat the query | Card URL works locally, 308s in prod | `trailingSlash: "always"` applies to the *path*: the slash goes before the `?` — `/og/card.png/?title=...` |
| Emoji in titles | Rendered as a missing-glyph box | Bundle an emoji-capable font, or strip emoji before rendering — text fonts like Inter have no emoji glyphs |

## Verifying It Works

```bash
# Check headers
curl -sI "https://yoursite.com/og/card.png/?title=Hello"
# Should: HTTP/2 200, content-type: image/png

# Download and verify
curl -s "https://yoursite.com/og/card.png/?title=Hello&subtitle=World" -o test.png
file test.png      # "PNG image data, 1200 x 630"
wc -c < test.png   # 20-80KB (not 0)

# Test template switching
curl -sI "https://yoursite.com/og/card.png/?title=Hello&template=dark"

# If signing is enabled: a tampered URL must 404
curl -sI "https://yoursite.com/og/card.png/?title=evil&sig=0000000000000000"

# Check bundle size (should be under 3MB compressed for free plan)
npx wrangler deploy --dry-run --outdir bundled/

# Social card validators
# Facebook: https://developers.facebook.com/tools/debug/
# Twitter/X: https://cards-dev.twitter.com/validator
# LinkedIn: https://www.linkedin.com/post-inspector/
```

## Design Tips

After iterating through many designs, here's what works for social feeds:

- **Make the title enormous** (72-100px). OG images display small in feeds. Small text disappears.
- **Include a subtitle** (excerpt/description) at ~28-32px for context.
- **Skip the site name and URL** in the image. The platform already shows the domain.
- **Use your site's actual fonts and colors**. The OG image should feel like your site.
- **Serif fonts stand out** in feeds full of sans-serif cards.
- **Subtle brand elements** (grid pattern, icon, accent line) work better than logos at small sizes.

## OG Images We Like

Programmatically generated (not photos) — good references for your own designs:

- **[GitHub repo cards](https://opengraph.githubassets.com/1/kvnang/workers-og)** — great layout density
- **[shadcn/ui](https://ui.shadcn.com/og?title=Introduction&description=shadcn%2Fui)** — massive title + description
- **[Nextra](https://nextra.site/og?title=Introduction)** — ultra-minimal
- **[Linear](https://linear.app/api/og/generic?title=PersonalWebsites&v=3)** — clean dark card
- **[scastiel.dev](https://scastiel.dev/api/og?title=Create%20OG%20images&date=2022-11-07)** — blog card with date

## Why This Exists

Generating OG images on Cloudflare Workers requires solving 5 problems that no existing library fully addresses:

1. **WASM must be statically imported** — Workers block dynamic `WebAssembly.instantiate()`
2. **No filesystem access** — can't `readFileSync` fonts at runtime
3. **No self-fetch** — Workers can't reliably fetch their own static assets
4. **Satori is strict** — undocumented HTML subset rules cause silent failures
5. **Response streaming breaks** — `response.body` produces 0-byte downloads

Libraries like `workers-og` solve #1. This repo solves all five.

## File Structure

```
cloudflare-og-image-worker/
  src/
    lib/
      og-card.ts               # Renderer + 3 templates (customize SITE_TITLE, fonts, colors)
      og-params.ts             # Param types, TEMPLATE_VERSION, URL codecs
      og-sign.ts               # buildOgCardUrl + optional HMAC signing
    pages/og/
      card.png.ts              # PRIMARY query-param endpoint
      d/[params]/card.png.ts   # Path-encoded variant
      [slug].png.ts            # Slug-based variant (CMS fetch)
    components/
      BaseHead.example.astro   # Head wiring example
    env.d.ts                   # *.ttf module declaration
    vite-plugin-raw-fonts.ts   # Vite plugin for font bundling
  fonts/
    Inter-Bold.ttf             # Default font (replace with yours)
    Inter-Regular.ttf          # Default font (replace with yours)
    LICENSE                    # SIL Open Font License (Inter)
  wrangler.example.jsonc       # Example Cloudflare config
  README.md                    # This file
```

## Future

An Astro integration (`astro-og-image-worker`) is planned that would reduce setup to:

```typescript
import ogImages from "astro-og-image-worker";
export default defineConfig({
  integrations: [ogImages({ fonts: ["./fonts/Inter-Bold.ttf"] })],
});
```

## License

MIT
