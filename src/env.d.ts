/// <reference types="astro/client" />

/**
 * Font imports are transformed into ArrayBuffers at build time by the
 * rawFonts Vite plugin (see vite-plugin-raw-fonts.ts). This declaration
 * makes those imports type-safe — copy it into your project (or merge it
 * into your existing src/env.d.ts).
 */
declare module "*.ttf" {
  const buffer: ArrayBuffer;
  export default buffer;
}
