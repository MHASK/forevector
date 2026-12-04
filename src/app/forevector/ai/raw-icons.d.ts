/**
 * Forevector: an AI logo's SVG source, as `~icons/ai/openai?raw` gives it (unplugin-icons' raw
 * compiler), for the canvas to draw (`logo-art.ts`). Its prefix is longer than `~icons/*`'s, so
 * TypeScript picks it over the Vue component the plain import gives.
 */
declare module '~icons/ai/*?raw' {
  const svg: string
  export default svg
}
