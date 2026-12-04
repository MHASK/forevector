/**
 * Forevector: a public web page rendered by the desktop app with its scripts, for a page pasted
 * as its address or one an agent asked to import. The desktop app opens it in a hidden webview of
 * its own, with nothing kept between pages, and holds it and everything it loads to public
 * addresses (`desktop/src/network/page.rs`, `render_proxy.rs`). The renderer and the scripts it
 * runs in the page load only when a page is rendered, as opening one does (`document/io/dom.ts`).
 */
import type { DesignViewport } from '@open-pencil/dom-css'

import type { RenderedWebPage } from '@/app/document/io/url/render/page'
import { IS_TAURI } from '@/constants'

/** Whether this app can run a page's scripts before importing it: only the desktop app can. */
export const RENDERS_PAGE_SCRIPTS = IS_TAURI

/**
 * The page at `url` as its scripts built it in a window of `viewport`'s size. `typedLocal` says
 * the person gave the address themselves, which lets one on this computer render too; an agent's
 * never does. Rejects where pages are not rendered, and when the render fails or is cancelled.
 */
export async function renderPublicPage(
  url: string,
  viewport: DesignViewport,
  { signal, typedLocal = false }: { signal?: AbortSignal; typedLocal?: boolean } = {}
): Promise<RenderedWebPage> {
  if (!RENDERS_PAGE_SCRIPTS) throw new Error('Only the desktop app runs a page’s scripts.')
  const { renderWebPage } = await import('@/app/document/io/url/render/page')
  return renderWebPage(url, viewport, signal, { typedLocal })
}
