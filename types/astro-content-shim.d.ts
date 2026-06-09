/**
 * Repo-internal shim so `npm run typecheck` passes without a generated Astro
 * project. Do NOT copy this file — in a real Astro project, `astro sync`
 * generates the actual astro:content types.
 */
declare module "astro:content" {
  export function getEntry(
    collection: string,
    slug: string,
  ): Promise<{ data: Record<string, any> } | undefined>;
}
