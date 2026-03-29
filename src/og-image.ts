/**
 * Dynamic OG Image Generator for Cloudflare Workers
 *
 * Generates 1200x630 PNG social sharing images using workers-og (satori + resvg-wasm).
 * Designed for Astro SSR on Cloudflare Workers, but the core logic works with
 * any framework that runs on Workers.
 *
 * Prerequisites:
 *   - workers-og installed (pnpm add workers-og)
 *   - rawFonts Vite plugin registered (see vite-plugin-raw-fonts.ts)
 *   - Font .ttf files in fonts/
 *   - nodejs_compat in wrangler.jsonc compatibility_flags
 */

import type { APIRoute } from "astro";
import { ImageResponse } from "workers-og";

// --- FONT IMPORTS ---
// These are transformed by the rawFonts Vite plugin at build time.
// Each import becomes an ArrayBuffer containing the raw font bytes.
// Replace these with your own fonts — any .ttf file works.
// @ts-ignore — transformed by rawFonts Vite plugin
import InterBold from "../../fonts/Inter-Bold.ttf";
// @ts-ignore — transformed by rawFonts Vite plugin
import InterRegular from "../../fonts/Inter-Regular.ttf";

// --- CONFIGURATION ---
// Customize these for your site.

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

/** Place a static fallback image at public/social-card.png */
const FALLBACK_IMAGE = "/social-card.png";

/** Cache: 1 day browser, 7 days CDN, stale-while-revalidate 1 day */
const CACHE_HEADERS = {
  "Content-Type": "image/png",
  "Cache-Control":
    "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
  "CDN-Cache-Control": "max-age=604800",
};

// --- HTML ENTITY CLEANUP ---
// CMS content often contains HTML entities that satori renders as literal text.
// Satori does NOT process HTML entities — you must convert them to real characters.

function cleanText(raw: string): string {
  return raw
    .replace(/&#8230;/g, "\u2026") // ellipsis
    .replace(/&#8217;/g, "\u2019") // right single quote
    .replace(/&#8216;/g, "\u2018") // left single quote
    .replace(/&#8220;/g, "\u201C") // left double quote
    .replace(/&#8221;/g, "\u201D") // right double quote
    .replace(/&#8211;/g, "\u2013") // en dash
    .replace(/&#8212;/g, "\u2014") // em dash
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, ""); // strip any remaining HTML tags
}

// --- TITLE DISPLAY HELPER ---
// Shared logic for truncating long titles and scaling font size.
// Extracted from templates to keep them DRY.

function prepareTitleDisplay(
  title: string,
  maxLength = 60,
  sizes: { short: string; medium: string; long: string } = {
    short: "96px",
    medium: "84px",
    long: "72px",
  },
): { displayTitle: string; fontSize: string } {
  const displayTitle =
    title.length > maxLength
      ? title.slice(0, maxLength - 3) + "..."
      : title;

  const fontSize =
    displayTitle.length > 40
      ? sizes.long
      : displayTitle.length > 25
        ? sizes.medium
        : sizes.short;

  return { displayTitle, fontSize };
}

function prepareSubtitle(subtitle: string | undefined, maxLength = 140): string {
  if (!subtitle) return "";
  const clean = cleanText(subtitle);
  return clean.length > maxLength ? clean.slice(0, maxLength - 3) + "..." : clean;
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
    siteNameHtml = `<div style="display: flex; font-size: 22px; color: #6b7280; font-family: Inter, sans-serif; margin-top: auto;">${data.siteName}</div>`;
  }

  return `<div style="display: flex; flex-direction: column; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; background-color: #0f172a; padding: 80px;"><div style="display: flex; width: 80px; height: 4px; background-color: #3b82f6; margin-bottom: 40px;"></div><div style="display: flex; font-size: ${fontSize}; font-weight: 700; color: #f8fafc; line-height: 1.1; letter-spacing: -0.02em; font-family: Inter, sans-serif;">${displayTitle}</div>${subtitleHtml}${siteNameHtml}</div>`;
}

// Map of available templates
const templates = {
  minimal: templateMinimal,
  grid: templateGrid,
  dark: templateDark,
} as const;

type TemplateName = keyof typeof templates;

// --- DATA FETCHING ---
// Choose the option that matches your data source, then delete the other.

interface PostMeta {
  title: string;
  subtitle?: string;
}

// Option A: Astro Content Collections (Markdown/MDX files)
// Works with any static content in src/content/
async function fetchPostData(slug: string): Promise<PostMeta | null> {
  try {
    const { getEntry } = await import("astro:content");
    const post = await getEntry("blog", slug);
    if (!post) return null;
    return {
      title: post.data.title,
      subtitle: post.data.description || post.data.excerpt,
    };
  } catch {
    return null;
  }
}

// Option B: CMS REST API (WordPress, Payload, Strapi, etc.)
// Uncomment this function and delete Option A if using a headless CMS.
//
// async function fetchPostData(slug: string): Promise<PostMeta | null> {
//   const apiUrl = import.meta.env.CMS_API_URL || "https://your-cms.example.com/api";
//   try {
//     // WordPress: /wp-json/wp/v2/posts?slug=${slug}
//     // Payload:   /api/posts?where[slug][equals]=${slug}
//     // Strapi:    /api/articles?filters[slug][$eq]=${slug}
//     const res = await fetch(`${apiUrl}/posts?slug=${slug}`);
//     if (!res.ok) return null;
//     const data = await res.json();
//     const post = data[0] || data.docs?.[0] || data.data?.[0];
//     if (!post) return null;
//     return {
//       title: post.title,
//       subtitle: post.excerpt || post.description,
//     };
//   } catch {
//     return null;
//   }
// }

// --- ASTRO ENDPOINT ---
// This is the actual route handler. For non-Astro frameworks, adapt the
// request/response handling but keep the ImageResponse + arrayBuffer pattern.

export const prerender = false;

export const GET: APIRoute = async ({ params, request }) => {
  const { slug } = params;
  if (!slug) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const post = await fetchPostData(slug);

    if (!post) {
      return new Response(null, {
        status: 302,
        headers: { Location: FALLBACK_IMAGE },
      });
    }

    // Template selection: use ?template=dark (or grid, minimal)
    // Defaults to "minimal". Invalid values fall back to "minimal".
    const url = new URL(request.url);
    const templateParam = url.searchParams.get("template") || "minimal";
    const templateName: TemplateName =
      templateParam in templates
        ? (templateParam as TemplateName)
        : "minimal";

    const html = templates[templateName]({
      title: post.title,
      subtitle: post.subtitle,
    });

    const response = new ImageResponse(html, {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: [
        {
          name: "Inter",
          data: InterBold,
          weight: 700,
          style: "normal",
        },
        {
          name: "Inter",
          data: InterRegular,
          weight: 400,
          style: "normal",
        },
      ],
    });

    // CRITICAL: Read the full ArrayBuffer before creating the response.
    // Passing response.body directly to new Response() produces 0-byte
    // downloads on Cloudflare Workers. This is the #1 most confusing bug.
    const pngBuffer = await response.arrayBuffer();

    if (pngBuffer.byteLength === 0) {
      return new Response(null, {
        status: 302,
        headers: { Location: FALLBACK_IMAGE },
      });
    }

    return new Response(pngBuffer, {
      status: 200,
      headers: CACHE_HEADERS,
    });
  } catch (err) {
    console.error("OG image generation failed:", err);
    return new Response(null, {
      status: 302,
      headers: { Location: FALLBACK_IMAGE },
    });
  }
};
