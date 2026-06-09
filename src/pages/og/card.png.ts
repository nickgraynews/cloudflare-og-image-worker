/**
 * PRIMARY OG card endpoint — a pure function of query params:
 *
 *   /og/card.png/?title=Hello%20World&subtitle=A%20subtitle&template=dark
 *
 * Every page already knows its own <title> and meta description at render
 * time, so it builds this URL itself (see BaseHead.example.astro). That
 * gives every page a real card — posts and non-posts alike — and because
 * the text is IN the URL, editing a title changes the URL, which busts the
 * CDN cache and makes social platforms refetch automatically.
 *
 * Optional signing: if the OG_SIGNING_SECRET Worker secret is set, requests
 * without a valid `sig` are rejected (see lib/og-sign.ts).
 */

import type { APIRoute } from "astro";
import { FALLBACK_IMAGE, renderOgCard } from "../../lib/og-card";
import { paramsFromSearch } from "../../lib/og-params";
import { verifyOgParams } from "../../lib/og-sign";

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  // The Cloudflare adapter exposes Worker secrets on locals.runtime.env at
  // request time. Cast structurally so this file works without the adapter's
  // generated types (copy-paste friendly).
  const secret = (
    locals as { runtime?: { env?: Record<string, string | undefined> } }
  ).runtime?.env?.OG_SIGNING_SECRET;

  const params = paramsFromSearch(url.searchParams);

  if (
    secret &&
    !(await verifyOgParams(params, url.searchParams.get("sig"), secret))
  ) {
    // Don't advertise that signing exists — plain 404.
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
    // Catastrophic last resort only — renderOgCard already retried inline.
    return new Response(null, {
      status: 302,
      headers: { Location: FALLBACK_IMAGE },
    });
  }
};
