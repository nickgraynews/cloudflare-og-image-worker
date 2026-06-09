/**
 * Portable OG card renderer for Cloudflare Workers.
 *
 * renderOgCard({title, subtitle, siteName, template}) -> 1200x630 PNG Response.
 * A pure function of its parameters — it never fetches from a CMS, so it
 * works for every page of any site (and is exactly the shape a central
 * multi-tenant OG worker needs: text in, PNG out).
 *
 * Prerequisites:
 *   - workers-og installed (pnpm add workers-og)
 *   - rawFonts Vite plugin registered (see vite-plugin-raw-fonts.ts)
 *   - Font .ttf files in fonts/ (satori needs .ttf — woff2/otf silently fail)
 *   - nodejs_compat + disable_nodejs_process_v2 in wrangler compatibility_flags
 */

import { ImageResponse } from "workers-og";
import type { OgCardParams, TemplateName } from "./og-params";

// Re-export the light shared types/constants so route files only need one import.
export {
  TEMPLATE_VERSION,
  type OgCardParams,
  type TemplateName,
} from "./og-params";

// --- FONT IMPORTS ---
// Transformed by the rawFonts Vite plugin at build time: each import becomes
// an ArrayBuffer of the raw font bytes (typed via src/env.d.ts).
// Replace these with your own fonts — any .ttf file works.
import InterBold from "../../fonts/Inter-Bold.ttf";
import InterRegular from "../../fonts/Inter-Regular.ttf";

// --- CONFIGURATION ---
// Customize these for your site.

/** Used when no title is passed, and for the last-resort retry card. */
export const SITE_TITLE = "My Site";

/** Place a static fallback image at public/social-card.png (only used by the
 * routes' catch blocks if even the minimal retry render fails). */
export const FALLBACK_IMAGE = "/social-card.png";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

/** Cache: 1 day browser, 7 days CDN, stale-while-revalidate 1 day.
 * Because the og:image URL carries the title text, a title/meta edit changes
 * the URL and busts these caches automatically — stable content stays cached
 * the full window. */
const CACHE_HEADERS = {
  "Content-Type": "image/png",
  "Cache-Control":
    "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
  "CDN-Cache-Control": "max-age=604800",
};

const FONTS = [
  {
    name: "Inter",
    data: InterBold,
    weight: 700 as const,
    style: "normal" as const,
  },
  {
    name: "Inter",
    data: InterRegular,
    weight: 400 as const,
    style: "normal" as const,
  },
];

// --- HTML ENTITY CLEANUP ---
// CMS text often arrives HTML-entity-encoded (&#8230;, &amp;, tags). Satori
// does NOT process HTML entities — they render as literal text — so we decode
// them to real characters here, inside the renderer, and callers can pass raw
// CMS text. Decoding numeric entities generically covers every &#NNNN; form.

function fromCodePointSafe(codePoint: number): string {
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return "";
  }
}

export function cleanText(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      fromCodePointSafe(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      fromCodePointSafe(parseInt(dec, 10)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, "") // strip any remaining HTML tags
    .trim();
}

// --- TEXT DISPLAY HELPERS ---
// Truncation uses Array.from so emoji / surrogate pairs are never split in
// half (plain .slice() can cut an emoji into a broken glyph).

function truncate(text: string, maxLength: number): string {
  const chars = Array.from(text);
  return chars.length > maxLength
    ? chars.slice(0, maxLength - 3).join("") + "..."
    : text;
}

function prepareTitleDisplay(
  rawTitle: string,
  maxLength = 60,
  sizes: { short: string; medium: string; long: string } = {
    short: "96px",
    medium: "84px",
    long: "72px",
  },
): { displayTitle: string; fontSize: string } {
  const displayTitle = truncate(cleanText(rawTitle), maxLength);
  const length = Array.from(displayTitle).length;

  const fontSize =
    length > 40 ? sizes.long : length > 25 ? sizes.medium : sizes.short;

  return { displayTitle, fontSize };
}

function prepareSubtitle(
  subtitle: string | undefined,
  maxLength = 140,
): string {
  if (!subtitle) return "";
  return truncate(cleanText(subtitle), maxLength);
}

// --- TEMPLATES ---
// Each template is a function that returns an HTML string.
// Satori rules (IMPORTANT — violating these causes silent failures):
//   1. Every <div> with 2+ children MUST have display: flex
//   2. No whitespace between elements (newlines = text nodes = errors)
//   3. No HTML entities — use literal Unicode characters
//   4. No display: grid or display: block — flex only
//   5. No box-shadow, text-shadow, transforms, or animations
//   6. Inline SVGs must use <img src="data:image/svg+xml,..."> not <svg>
//   7. font-family must exactly match the name in the fonts[] array

interface TemplateData {
  title: string;
  subtitle?: string;
  siteName?: string;
}

/**
 * Minimal template layout:
 * ┌────────────────────────────────────────┐
 * │  padding: 80px                         │
 * │                                        │
 * │  Title (72-96px, bold, #111827)        │
 * │  Subtitle (28px, #6b7280)             │
 * │                                        │
 * └────────────────────────────────────────┘
 * 1200x630, white bg, vertically centered
 */
function templateMinimal(data: TemplateData): string {
  const { displayTitle, fontSize } = prepareTitleDisplay(data.title);
  const short = prepareSubtitle(data.subtitle);

  let subtitleHtml = "";
  if (short) {
    subtitleHtml = `<div style="display: flex; font-size: 28px; color: #6b7280; line-height: 1.4; font-family: Inter, sans-serif; margin-top: 24px;">${short}</div>`;
  }

  return `<div style="display: flex; flex-direction: column; justify-content: center; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; background-color: #ffffff; padding: 80px;"><div style="display: flex; font-size: ${fontSize}; font-weight: 700; color: #111827; line-height: 1.1; letter-spacing: -0.02em; font-family: Inter, sans-serif;">${displayTitle}</div>${subtitleHtml}</div>`;
}

/**
 * Grid template layout:
 * ┌──────────────────────────────┬─────────┐
 * │  padding: 60px 70px         │         │
 * │                             │  (room  │
 * │  Title (80-100px, bold)     │  for    │
 * │  Subtitle (32px, italic)    │  icon)  │
 * │                             │         │
 * └──────────────────────────────┴─────────┘
 * 1200x630, cream bg (#f7f5f2), subtle grid lines
 */
function templateGrid(data: TemplateData): string {
  const { displayTitle, fontSize } = prepareTitleDisplay(data.title, 60, {
    short: "100px",
    medium: "92px",
    long: "80px",
  });
  const short = prepareSubtitle(data.subtitle);

  let subtitleHtml = "";
  if (short) {
    subtitleHtml = `<div style="display: flex; font-size: 32px; color: #6b635c; line-height: 1.35; font-family: Inter, sans-serif; font-style: italic; margin-top: 20px;">${short}</div>`;
  }

  return `<div style="display: flex; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; background-color: #f7f5f2; background-image: linear-gradient(rgba(226,221,213,0.55) 1px, transparent 1px), linear-gradient(90deg, rgba(226,221,213,0.55) 1px, transparent 1px); background-size: 56px 56px; font-family: Inter, sans-serif;"><div style="display: flex; flex-direction: column; justify-content: center; padding: 60px 70px; flex: 1;"><div style="display: flex; font-size: ${fontSize}; font-weight: 700; color: #2d2a27; line-height: 1.05; letter-spacing: -0.02em;">${displayTitle}</div>${subtitleHtml}</div></div>`;
}

/**
 * Dark template layout:
 * ┌────────────────────────────────────────┐
 * │  padding: 80px                         │
 * │  ━━━━━ blue accent (80x4, #3b82f6)    │
 * │                                        │
 * │  Title (72-96px, bold, #f8fafc)        │
 * │  Subtitle (28px, #9ca3af)             │
 * │                                        │
 * │  Site Name (22px, #6b7280, bottom)     │
 * └────────────────────────────────────────┘
 * 1200x630, dark navy bg (#0f172a)
 */
function templateDark(data: TemplateData): string {
  const { displayTitle, fontSize } = prepareTitleDisplay(data.title);
  const short = prepareSubtitle(data.subtitle);

  let subtitleHtml = "";
  if (short) {
    subtitleHtml = `<div style="display: flex; font-size: 28px; color: #9ca3af; line-height: 1.4; font-family: Inter, sans-serif; margin-top: 24px;">${short}</div>`;
  }

  let siteNameHtml = "";
  if (data.siteName) {
    siteNameHtml = `<div style="display: flex; font-size: 22px; color: #6b7280; font-family: Inter, sans-serif; margin-top: auto;">${cleanText(data.siteName)}</div>`;
  }

  return `<div style="display: flex; flex-direction: column; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; background-color: #0f172a; padding: 80px;"><div style="display: flex; width: 80px; height: 4px; background-color: #3b82f6; margin-bottom: 40px;"></div><div style="display: flex; font-size: ${fontSize}; font-weight: 700; color: #f8fafc; line-height: 1.1; letter-spacing: -0.02em; font-family: Inter, sans-serif;">${displayTitle}</div>${subtitleHtml}${siteNameHtml}</div>`;
}

export const templates: Record<TemplateName, (data: TemplateData) => string> = {
  minimal: templateMinimal,
  grid: templateGrid,
  dark: templateDark,
};

function resolveTemplate(name: string | undefined): TemplateName {
  return name && name in templates ? (name as TemplateName) : "minimal";
}

// --- RENDERER ---

async function renderHtmlToPng(html: string): Promise<ArrayBuffer> {
  const response = new ImageResponse(html, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: FONTS,
  });
  // CRITICAL: read the full ArrayBuffer before constructing the final
  // Response. Passing response.body straight through produces 0-byte
  // downloads on Cloudflare Workers. This is the #1 most confusing bug.
  return response.arrayBuffer();
}

/**
 * Render a 1200x630 OG card PNG from title + optional subtitle. Returns a
 * 200 Response with cache headers.
 *
 * Failure behavior (production-learned): render inline, don't redirect.
 * Social scrapers handle a direct 200 image better than a 302, and a 302
 * depends on a static file existing. If the requested render yields 0 bytes
 * (satori silently fails on bad input), retry once with a title-only minimal
 * card; throw only if even that fails — callers (the route files) catch and
 * 302 to FALLBACK_IMAGE as the catastrophic last resort.
 */
export async function renderOgCard(params: OgCardParams): Promise<Response> {
  const template = resolveTemplate(params.template);
  const title = params.title && params.title.trim() ? params.title : SITE_TITLE;

  let pngBuffer = await renderHtmlToPng(
    templates[template]({
      title,
      subtitle: params.subtitle,
      siteName: params.siteName,
    }),
  );

  if (pngBuffer.byteLength === 0) {
    // Minimal retry: site title only, simplest template.
    pngBuffer = await renderHtmlToPng(templateMinimal({ title: SITE_TITLE }));
    if (pngBuffer.byteLength === 0) {
      throw new Error("OG card render produced 0 bytes");
    }
  }

  return new Response(pngBuffer, { status: 200, headers: CACHE_HEADERS });
}
