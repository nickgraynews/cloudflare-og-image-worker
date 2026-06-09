/**
 * Optional HMAC URL signing for the OG card endpoints.
 *
 * Why: an unsigned query-param endpoint is an open image generator — anyone
 * can render arbitrary text with your Worker (cache pollution, abuse, free
 * compute). Signing makes URLs tamper-proof: only your own pages can mint
 * valid card URLs.
 *
 * How: pages sign at render time with a secret only the Worker knows
 * (`OG_SIGNING_SECRET`, set via `npx wrangler secret put OG_SIGNING_SECRET`),
 * and the card endpoints verify before rendering. If the secret is absent,
 * signing is disabled and the endpoints render unsigned requests — so the
 * template works out of the box and you can turn protection on later.
 *
 * Uses WebCrypto (crypto.subtle) rather than node:crypto on purpose: it runs
 * identically on Cloudflare Workers (no compatibility flag needed), in Node
 * 20+ build scripts, and in any other edge runtime.
 */

import {
  TEMPLATE_VERSION,
  encodePathParams,
  type OgCardParams,
} from "./og-params";

const SIG_LENGTH = 16; // 64 bits of a SHA-256 HMAC — ample for abuse prevention

const encoder = new TextEncoder();

// Module-level CryptoKey cache. Safe global state: deterministic per secret,
// never request-scoped. Avoids re-importing the key on every render.
let cachedKey: { secret: string; key: CryptoKey } | null = null;

async function getHmacKey(secret: string): Promise<CryptoKey> {
  if (cachedKey?.secret === secret) return cachedKey.key;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  cachedKey = { secret, key };
  return key;
}

/**
 * Canonical signing input: sorted `key=value` lines (decoded values),
 * excluding `sig` and empty values. Both URL styles parse to the same params
 * record, so one canonicalization covers both.
 */
export function canonicalize(
  params: Record<string, string | undefined>,
): string {
  return Object.keys(params)
    .filter(
      (key) => key !== "sig" && params[key] !== undefined && params[key] !== "",
    )
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("\n");
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Compute the (truncated, hex) signature for a params record. */
export async function signOgParams(
  params: Record<string, string | undefined>,
  secret: string,
): Promise<string> {
  const key = await getHmacKey(secret);
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(canonicalize(params)),
  );
  return toHex(mac).slice(0, SIG_LENGTH);
}

/**
 * Verify a signature against a params record. Comparison is timing-safe:
 * both signatures are hashed to fixed-size digests first, so the byte
 * comparison can't leak anything about the expected value.
 */
export async function verifyOgParams(
  params: Record<string, string | undefined>,
  sig: string | null | undefined,
  secret: string,
): Promise<boolean> {
  if (!sig) return false;
  const expected = await signOgParams(params, secret);
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(sig)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i] ^ bv[i];
  return diff === 0;
}

export interface BuildOgCardUrlOptions {
  /**
   * Signing secret. Pass Astro.locals.runtime?.env?.OG_SIGNING_SECRET (the
   * Cloudflare adapter exposes Worker secrets there at request time). When
   * undefined, the URL is built unsigned.
   */
  secret?: string;
  /** "query" (default) or "path" (Cloudinary-style path-encoded). */
  style?: "query" | "path";
  /** Mount point of the OG routes. Default "/og". */
  basePath?: string;
  /** Optional absolute origin, e.g. "https://og.example.com" for a central worker. */
  baseUrl?: string;
  /** Extra params to include and sign, e.g. { site: "my-site" }. */
  extraParams?: Record<string, string>;
}

/**
 * One-stop helper for layouts/head components: builds the card URL for a
 * page's title + description, appends v=TEMPLATE_VERSION (cache busting on
 * template edits), and signs when a secret is provided.
 *
 *   const cardURL = await buildOgCardUrl(
 *     { title, subtitle: description },
 *     { secret: Astro.locals.runtime?.env?.OG_SIGNING_SECRET },
 *   );
 */
export async function buildOgCardUrl(
  cardParams: OgCardParams,
  options: BuildOgCardUrlOptions = {},
): Promise<string> {
  const { secret, style = "query", basePath = "/og", baseUrl = "" } = options;

  const params: Record<string, string | undefined> = {
    title: cardParams.title,
    subtitle: cardParams.subtitle,
    siteName: cardParams.siteName,
    template: cardParams.template,
    v: String(TEMPLATE_VERSION),
    ...options.extraParams,
  };

  const sig = secret ? await signOgParams(params, secret) : undefined;

  if (style === "path") {
    const segment = encodePathParams(sig ? { ...params, sig } : params);
    // trailingSlash note: the slash goes after card.png (path rule).
    return `${baseUrl}${basePath}/d/${segment}/card.png/`;
  }

  const search = new URLSearchParams();
  for (const key of Object.keys(params).sort()) {
    const value = params[key];
    if (value !== undefined && value !== "") search.set(key, value);
  }
  if (sig) search.set("sig", sig);
  // trailingSlash: "always" applies to the path, not the query — slash
  // before the "?".
  return `${baseUrl}${basePath}/card.png/?${search.toString()}`;
}
