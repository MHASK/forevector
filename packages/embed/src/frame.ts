import { getQuery, parseURL } from 'ufo'

import { createEmbedPort, type EmbedHandlers, type EmbedListener, type EmbedPeer } from './port'
import { frameEvents, frameMethods, pageMethods, type FrameMethods } from './protocol'

/**
 * Forevector: the scheme of an editor's webview, the page VS Code and the editors built on it show
 * an extension in (`vscode-webview://<id>`), which the IDE extension frames the app from
 * (`packages/ide`), and the id such a page's host may be.
 */
const EDITOR_WEBVIEW_PROTOCOL = 'vscode-webview:'
const EDITOR_WEBVIEW_ID = /^[a-z0-9][a-z0-9-]{0,127}$/i

/**
 * The origin of the page an OpenPencil frame answers, from the frame's own address: its last
 * `embedder` parameter, as the browser writes origins, or null when it names none or names more
 * than an `http:` or `https:` origin. Credentials, a path, a query, or a fragment after the origin
 * are refused rather than dropped, so a typo cannot widen who the frame answers.
 */
export function readEmbedderOrigin(search: string): string | null {
  const value = getQuery(search).embedder
  const given = Array.isArray(value) ? value.at(-1) : value
  if (typeof given !== 'string') return null
  const { protocol, auth, host, pathname, search: query, hash } = parseURL(given)
  if (auth || !host || (pathname !== '' && pathname !== '/') || query || hash) return null
  // Forevector: an editor's webview origin, written by hand as its editor writes it, since a
  // browser that does not know the scheme gives such an address no origin of its own.
  if (protocol === EDITOR_WEBVIEW_PROTOCOL) {
    return EDITOR_WEBVIEW_ID.test(host) ? `vscode-webview://${host.toLowerCase()}` : null
  }
  if (protocol !== 'https:' && protocol !== 'http:') return null
  // Written as the browser writes origins, which is what a message's origin is compared with.
  return URL.canParse(given) ? new URL(given).origin : null
}

export type ServeEmbedderOptions = {
  /** The page's origin, as `readEmbedderOrigin` reads it. */
  origin: string
  /** The frame's own window. */
  listener: EmbedListener
  /** The page around the frame: the frame's `parent`. */
  page: EmbedPeer
  /**
   * What this frame can do besides `connect`, which it always answers; whatever it leaves out,
   * the page is told is not available.
   */
  handlers: Omit<EmbedHandlers<FrameMethods>, 'connect'>
}

/**
 * The frame's side: answers the page's requests, asks the page to keep a file, and tells it
 * what happens. It says `ready` as soon as it listens, so a page that connected before the frame
 * loaded connects again.
 */
export function serveEmbedder({ origin, listener, page, handlers }: ServeEmbedderOptions) {
  const port = createEmbedPort({
    listener,
    peer: page,
    origin,
    local: frameMethods,
    remote: pageMethods,
    heard: {},
    told: frameEvents,
    handlers: { ...handlers, connect: () => ({}) }
  })
  port.tell('ready', {})
  return port
}

export type EmbedderConnection = ReturnType<typeof serveEmbedder>
