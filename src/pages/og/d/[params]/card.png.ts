/**
 * Path-encoded variant of the OG card endpoint (Cloudinary/nuxt-og-image
 * style) for CDN configurations that strip or ignore query strings:
 *
 *   /og/d/template_dark,title_Hello%20World,v_1/card.png/
 *
 * Same params, same renderer, same optional signing as /og/card.png — only
 * the URL encoding differs. Build these URLs with
 * buildOgCardUrl(params, { style: "path" }).
 */

import type { APIRoute } from "astro";
import { FALLBACK_IMAGE, renderOgCard } from "../../../../lib/og-card";
import {
  extractPathParamsSegment,
  parsePathParams,
} from "../../../../lib/og-params";
import { verifyOgParams } from "../../../../lib/og-sign";

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  // Parse from the RAW pathname, not the decoded route param: Astro decodes
  // %2C back to "," before we could split on it, which would corrupt values
  // that contain commas.
  const rawSegment = extractPathParamsSegment(url.pathname);
  if (!rawSegment) {
    return new Response("Not found", { status: 404 });
  }

  const { sig, ...params } = parsePathParams(rawSegment);

  const secret = (
    locals as { runtime?: { env?: Record<string, string | undefined> } }
  ).runtime?.env?.OG_SIGNING_SECRET;

  if (secret && !(await verifyOgParams(params, sig, secret))) {
    return new Response("Not found", { status: 404 });
  }

  try {
    return await renderOgCard(params);
  } catch (err) {
    console.error(
      JSON.stringify({
        message: "OG card render failed",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return new Response(null, {
      status: 302,
      headers: { Location: FALLBACK_IMAGE },
    });
  }
};
