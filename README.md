# cloudflare-og-image-worker

Generate beautiful, dynamic Open Graph images on Cloudflare Workers. No Puppeteer, no external services, no runtime font fetching. Just a Worker that returns PNGs.

Built for **Astro + Cloudflare Workers**, but the core patterns work with any framework on Workers.

**What this solves:** OG image generation on Cloudflare Workers is hard. WASM modules must be statically imported. Fonts can't be fetched at runtime. Satori's HTML subset has undocumented rules. Response streaming breaks on Workers. This repo packages all the fixes.

## Quick Start

### 1. Install workers-og

```bash
pnpm add workers-og
```

That's it. `workers-og` bundles satori + resvg-wasm. You don't need to install them separately.

### 2. Add Fonts

This repo includes [Inter](https://rsms.me/inter/) (Bold and Regular) in `fonts/`. You can use them as-is or replace them with your own.

**To use different fonts:** drop any `.ttf` file into `fonts/` and update the imports in `og-image.ts`.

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

**Font sizing tips:**
- Each font adds ~200-400KB to your Worker bundle. Two fonts is typical.
- Cloudflare Workers free plan allows 3MB compressed. Two fonts + workers-og fits fine.
- If you need many weights, consider a [variable font](https://fonts.google.com/?vfonly=true) (one file, all weights).
- Check your bundle size: `wrangler deploy --dry-run --outdir bundled/`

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

### 4. Create the OG Endpoint

Copy `src/og-image.ts` to `src/pages/og/[slug].png.ts` in your Astro project. Customize:

- **Data source** — the file includes two options:
  - **Option A: Astro Content Collections** — reads title/description from your Markdown frontmatter. Works out of the box if you use `src/content/`.
  - **Option B: CMS REST API** — commented-out example for WordPress, Payload, Strapi, or any REST API. Uncomment and delete Option A.
- **Font imports** — update the paths if you changed font files
- **Template** — defaults to `minimal`. Switch via `?template=dark` query param or hardcode your choice.
- **Colors and fonts** — match your site's design

### 5. Wire Up the Meta Tag

```astro
---
// In your layout (e.g., BlogPost.astro)
const ogImage = `/og/${post.slug}.png/`;
---
<meta property="og:image" content={new URL(ogImage, Astro.site).href} />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:image" content={new URL(ogImage, Astro.site).href} />
```

### 6. Add nodejs_compat to Wrangler

```jsonc
// wrangler.jsonc
{
  "compatibility_flags": ["nodejs_compat", "disable_nodejs_process_v2"]
}
```

See `wrangler.example.jsonc` for a full example.

## Templates

Three built-in templates. Select at runtime with `?template=minimal` (or `grid`, `dark`). Invalid values fall back to `minimal`.

### Minimal
Clean white background, huge title, optional subtitle. Inspired by [shadcn/ui](https://ui.shadcn.com) and [Nextra](https://nextra.site).

### Grid
Cream background with subtle grid lines, huge title, italic subtitle. The style used on [friendshiprecession.com](https://friendshiprecession.com).

### Dark
Dark navy background, white text, blue accent line, optional site name. Inspired by [Linear](https://linear.app) and [GitHub](https://github.com) repo cards.

### Writing Your Own Template

Templates are functions that return HTML strings. Follow these satori rules:

```typescript
function myTemplate(data: TemplateData): string {
  // Return a single continuous HTML string — no line breaks between elements
  return `<div style="display: flex; width: 1200px; height: 630px; background: #000; padding: 80px;"><div style="display: flex; font-size: 72px; color: #fff; font-family: Inter, sans-serif;">${data.title}</div></div>`;
}
```

Add your template to the `templates` map in `og-image.ts` and it becomes selectable via `?template=yourname`.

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

4. **No HTML entities**. Satori renders `&#8230;` as literal text. Use real Unicode characters: `...` becomes `\u2026`.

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
| HTML entities in text | `&#8230;` appears as literal text | Use Unicode characters directly |
| `response.body` piped to new Response | 200 status but 0 bytes downloaded | Use `await response.arrayBuffer()` then `new Response(pngBuffer)` |
| Font file too small (<5KB) | You downloaded an error page, not a font | Verify with `file font.ttf` — should say "TrueType Font data" |
| Fonts in `public/` fetched at runtime | Empty response or infinite recursion | Bundle via Vite plugin, not runtime fetch |
| Google Fonts returns woff2 | Satori can't read the font | Add `User-Agent: Mozilla/5.0` header when fetching CSS |
| `@cf-wasm/og` GoogleFont class | Text never renders on Workers | Use `workers-og` with bundled fonts instead |
| Missing `nodejs_compat` flag | WASM initialization fails | Add `"nodejs_compat"` to wrangler.jsonc `compatibility_flags` |

## Verifying It Works

```bash
# Check headers
curl -sI "https://yoursite.com/og/your-post-slug.png/"
# Should: HTTP/2 200, content-type: image/png

# Download and verify
curl -s "https://yoursite.com/og/your-post-slug.png/" -o test.png
file test.png      # "PNG image data, 1200 x 630"
wc -c < test.png   # 20-80KB (not 0)

# Test the fallback
curl -sI "https://yoursite.com/og/nonexistent.png/"
# Should: 302 redirect to fallback image

# Test template switching
curl -sI "https://yoursite.com/og/your-post-slug.png/?template=dark"

# Check bundle size (should be under 3MB compressed for free plan)
wrangler deploy --dry-run --outdir bundled/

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
    og-image.ts                  # OG image endpoint with 3 templates
    vite-plugin-raw-fonts.ts     # Vite plugin for font bundling
  fonts/
    Inter-Bold.ttf               # Default font (replace with yours)
    Inter-Regular.ttf            # Default font (replace with yours)
    LICENSE                      # SIL Open Font License (Inter)
  wrangler.example.jsonc         # Example Cloudflare config
  README.md                      # This file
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
