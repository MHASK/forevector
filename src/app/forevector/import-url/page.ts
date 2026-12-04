/**
 * Forevector: a web page imported from its address, fetched as untrusted: one an agent asked to
 * import (`import_html` with `url`), or one the person pasted (`paste.ts`). Only a public address:
 * never this computer's network, and this computer only when the person gave the address
 * (`address.ts`). On the desktop it is rendered first, its scripts building it in a hidden webview
 * held to public addresses (`render.ts`), and else comes through the app's host, which holds it to
 * public addresses by where its name leads; in the browser, through the browser, which reads only
 * pages whose site lets other sites read them, and no server fetches it in its place. In the
 * browser nothing of the page runs: its HTML is only read and laid out.
 */
import type { DesignResourceFetch, DesignViewport } from '@open-pencil/dom-css'
import { isAbortError } from '@open-pencil/std/errors'

import { pageFetch } from '@/app/document/io/url/fetch'
import { IS_TAURI } from '@/constants'

import { webAddressProblem } from './address'
import { renderPublicPage } from './render'

export interface FetchPageOptions {
  signal?: AbortSignal
  /** The fetch for one page's files, `pageFetch`; tests give their own. */
  fetchFor?: (pageURL: string) => DesignResourceFetch
  /** The person gave the address, which lets one on this computer through; an agent's never. */
  typed?: boolean
  /**
   * Renders the page with its scripts in a window of this size first, on the desktop; a page that
   * cannot be rendered is fetched instead. Tests give `render: false` or their own renderer.
   */
  render?: DesignViewport
  renderer?: typeof renderPublicPage
}

export interface FetchedPage {
  /** The page's address after redirects, which its relative files are read against. */
  url: string
  html: string
  /** Its scripts built it before it was read. */
  rendered: boolean
}

/** Throws, in plain words, when `url` is not a public web page that may be imported. */
function assertPublic(url: URL, typed: boolean): void {
  const problem = webAddressProblem(url, { typed })
  if (problem === 'scheme') throw new Error('Only http and https pages can be imported.')
  if (problem) {
    throw new Error(
      typed
        ? 'Only public web pages, or this computer’s own (localhost), can be imported; other addresses on its network are refused.'
        : 'Only public web pages can be imported: addresses on this computer or its network are refused.'
    )
  }
}

/** The page as its scripts built it, or null when it could not be rendered. */
async function renderedPage(
  url: URL,
  viewport: DesignViewport,
  typed: boolean,
  renderer: typeof renderPublicPage,
  signal: AbortSignal | undefined
): Promise<FetchedPage | null> {
  try {
    const rendered = await renderer(url.href, viewport, { signal, typedLocal: typed })
    return { url: rendered.url, html: rendered.html, rendered: true }
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw error
    return null
  }
}

/** Reads the page at `address`, refusing any that is not a public web page. */
export async function fetchPublicPage(
  address: string,
  {
    signal,
    fetchFor = pageFetch,
    typed = false,
    render,
    renderer = renderPublicPage
  }: FetchPageOptions = {}
): Promise<FetchedPage> {
  if (!URL.canParse(address)) throw new Error('Pass url as a whole http or https address.')
  const url = new URL(address)
  assertPublic(url, typed)
  // Where pages are not rendered, as in the browser, the renderer refuses and the page is fetched.
  const rendered = render ? await renderedPage(url, render, typed, renderer, signal) : null
  if (rendered) {
    // Its scripts may have sent it elsewhere, which is held to the same rule.
    assertPublic(new URL(rendered.url), typed)
    return rendered
  }
  const resource = await fetchFor(url.href)(url.href, signal ?? new AbortController().signal)
  signal?.throwIfAborted()
  if (!resource) {
    throw new Error(
      IS_TAURI
        ? `Could not read ${url.href}.`
        : `Could not read ${url.href}. In the browser only pages whose site lets other sites read them can be imported; the desktop app imports any public page.`
    )
  }
  // A redirect may lead anywhere, so where it ended is held to the same rule.
  assertPublic(new URL(resource.url), typed)
  if (resource.contentType && !/html|xml/i.test(resource.contentType)) {
    throw new Error(`${resource.url} is not a web page (${resource.contentType}).`)
  }
  return { url: resource.url, html: new TextDecoder().decode(resource.bytes), rendered: false }
}
