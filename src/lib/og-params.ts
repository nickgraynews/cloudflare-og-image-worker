/**
 * Shared OG card parameter types + URL parameter codecs.
 *
 * This module is deliberately LIGHT — it imports nothing heavy, so it (and
 * og-sign.ts, which imports it) can be used from layout/head components
 * without pulling workers-og + fonts into every page's bundle.
 *
 * Two URL styles are supported, both parsing to the same params object:
 *
 *   Query style (primary):
 *     /og/card.png/?title=Hello%20World&template=dark&v=1&sig=ab12cd34ef56ab12
 *
 *   Path-encoded style (for CDN configs that strip or ignore query strings):
 *     /og/d/title_Hello%20World,template_dark,v_1,sig_ab12cd34ef56ab12/card.png/
 */

/**
 * Bump this when you edit a template's look. It is emitted as `v=` in every
 * URL built by buildOgCardUrl, so bumping it changes every og:image URL —
 * which busts both the CDN cache AND social platforms' by-URL caches.
 * (Cheaper alternative to build-time component hashing; see
 * docs/2026-04-04 Future Improvements, item 4.)
 */
export const TEMPLATE_VERSION = 1;

export type TemplateName = "minimal" | "grid" | "dark";

export interface OgCardParams {
  title?: string;
  subtitle?: string;
  siteName?: string;
  /** One of TemplateName; anything else falls back to "minimal". */
  template?: string;
}

/**
 * Collect ALL query params except `sig` into a plain record.
 * Returning everything (not just known keys) keeps signing future-proof:
 * any param you add later (e.g. `site` on a multi-tenant worker) is
 * automatically part of the signed canonical string.
 */
export function paramsFromSearch(
  searchParams: URLSearchParams,
): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of searchParams) {
    if (key !== "sig") params[key] = value;
  }
  return params;
}

/**
 * Encode params as a single path segment of comma-separated `key_value`
 * pairs (Cloudinary/nuxt-og-image style). Values are URI-encoded, so commas
 * and underscores inside values can't break parsing. Keys must not contain
 * underscores.
 */
export function encodePathParams(
  params: Record<string, string | undefined>,
): string {
  return Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .sort()
    .map((key) => `${key}_${encodeURIComponent(params[key] as string)}`)
    .join(",");
}

/**
 * Parse a RAW (still percent-encoded) path segment produced by
 * encodePathParams. Important: pass the raw segment extracted from
 * url.pathname, NOT a framework-decoded route param — frameworks decode
 * %2C back to "," before you can split on it.
 */
export function parsePathParams(rawSegment: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const pair of rawSegment.split(",")) {
    const sep = pair.indexOf("_");
    if (sep <= 0) continue;
    const key = pair.slice(0, sep);
    try {
      params[key] = decodeURIComponent(pair.slice(sep + 1));
    } catch {
      // Malformed percent-encoding — skip the pair rather than throw.
    }
  }
  return params;
}

/**
 * Extract the raw params segment from a path-encoded card URL's pathname,
 * e.g. "/og/d/title_Hi,v_1/card.png/" -> "title_Hi,v_1".
 * Returns null if the pathname doesn't match the expected shape.
 */
export function extractPathParamsSegment(pathname: string): string | null {
  const match = pathname.match(/\/d\/([^/]+)\/card\.png\/?$/);
  return match ? match[1] : null;
}
