/**
 * Vite plugin that converts font files (.ttf, .otf, .woff) into inlined
 * Uint8Array ArrayBuffers at build time.
 *
 * Why this exists:
 * Cloudflare Workers have no filesystem. You can't readFileSync or fetch
 * fonts from your own Worker URL at runtime (it either fails silently or
 * causes infinite recursion). This plugin reads font files during the Vite
 * build (in Node.js) and inlines the raw bytes into the JS bundle.
 *
 * Usage in astro.config.ts (or vite.config.ts):
 *
 *   import { rawFonts } from "./src/vite-plugin-raw-fonts";
 *
 *   export default defineConfig({
 *     vite: {
 *       plugins: [rawFonts([".ttf"])],
 *       assetsInclude: ["**\/*.ttf"],
 *     },
 *   });
 *
 * Then import fonts in your endpoint:
 *
 *   // @ts-ignore — transformed by rawFonts plugin
 *   import MyFont from "../../fonts/MyFont.ttf";
 *   // MyFont is an ArrayBuffer ready for satori's fonts[] array
 */

import fs from "node:fs";
import type { Plugin } from "vite";

export function rawFonts(exts: string[]): Plugin {
  return {
    name: "vite-plugin-raw-fonts",
    transform(_code, id) {
      if (exts.some((ext) => id.endsWith(ext))) {
        const buffer = fs.readFileSync(id);
        return {
          code: `export default new Uint8Array([${buffer.join(",")}]).buffer`,
          map: null,
        };
      }
    },
  };
}
