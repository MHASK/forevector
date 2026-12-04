/**
 * The clipboard format a capture is written in, as Tomadora reads it
 * (`src/app/forevector/capture/clipboard.ts`): the marker first, then a page whose head holds a
 * `<meta name="tomadora-capture">` describing the capture and a `<base>` naming where it came
 * from, and whose elements carry their computed styles inline. A test keeps both sides equal.
 */

/** Starts every capture, before any other markup. */
export const CAPTURE_MARKER = '<!--(tomadora-capture)-->'

/** The name of the meta element that describes the capture. */
export const CAPTURE_META_NAME = 'tomadora-capture'

/** The version of the format written here. */
export const CAPTURE_FORMAT_VERSION = 1

/** The most markup one capture may hold; a larger page is refused rather than cut short. */
export const MAX_CAPTURE_BYTES = 15 * 1024 * 1024

/** What a capture says about itself. */
export interface CaptureMeta {
  v: typeof CAPTURE_FORMAT_VERSION
  url: string
  title?: string
  scope: 'page' | 'element'
  width: number
  height: number
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

/** `value` safe inside a double-quoted attribute or as text. */
export function escapeHTML(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character)
}

/** The whole capture: marker, head with its description, and the body markup. */
export function captureDocument({
  meta,
  head,
  body
}: {
  meta: CaptureMeta
  /** Extra head markup, such as the page's font faces. */
  head: string
  /** The `<body …>…</body>` element. */
  body: string
}): string {
  const description = escapeHTML(JSON.stringify(meta))
  const title = meta.title ? `<title>${escapeHTML(meta.title)}</title>` : ''
  return (
    `${CAPTURE_MARKER}<!doctype html><html><head><meta charset="utf-8">` +
    `<meta name="${CAPTURE_META_NAME}" content="${description}">` +
    `<base href="${escapeHTML(meta.url)}">${title}${head}</head>${body}</html>`
  )
}
