/**
 * Forevector: the clipboard format the Tomadora capture extension (`packages/chrome-capture`)
 * writes. A web page, or one element of it, as HTML whose elements carry their computed styles
 * inline, so it lays out as it showed without the page's stylesheets, and whose pictures keep
 * their full addresses. The marker comes first, then a `<meta name="tomadora-capture">` that says
 * where it came from and the size it showed at, then the markup.
 *
 * It goes on the clipboard as `text/html` and as `text/plain` too, since the desktop app's
 * clipboard reads text only. A paste that finds the marker in either lays the capture out as
 * layers at once, with no text pasted first.
 */
import * as v from 'valibot'

/** Starts every capture, before any other markup. */
export const CAPTURE_MARKER = '<!--(tomadora-capture)-->'

/** The name of the meta element that describes the capture. */
export const CAPTURE_META_NAME = 'tomadora-capture'

/** The version of the format this app reads. */
export const CAPTURE_FORMAT_VERSION = 1

const sizeSchema = v.pipe(v.number(), v.finite(), v.minValue(1), v.maxValue(100_000))

const captureMetaSchema = v.object({
  v: v.literal(CAPTURE_FORMAT_VERSION),
  /** The address of the page it was captured from. */
  url: v.pipe(v.string(), v.maxLength(4096)),
  title: v.optional(v.pipe(v.string(), v.maxLength(1024))),
  /** A whole page or one element of it. */
  scope: v.picklist(['page', 'element']),
  /** The size it showed at, in CSS pixels. */
  width: sizeSchema,
  height: sizeSchema
})

/** What a capture says about itself. */
export type CaptureMeta = v.InferOutput<typeof captureMetaSchema>

/** A capture found on the clipboard: its markup, and what it says about itself when it says so. */
export interface ClipboardCapture {
  markup: string
  meta: CaptureMeta | null
}

/** The capture's own description, read from its meta element; null when missing or malformed. */
export function readCaptureMeta(markup: string): CaptureMeta | null {
  const document = new DOMParser().parseFromString(markup, 'text/html')
  const content = document
    .querySelector(`meta[name="${CAPTURE_META_NAME}"]`)
    ?.getAttribute('content')
  if (!content) return null
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), captureMetaSchema), content)
  return parsed.success ? parsed.output : null
}

/** Whether `text` is a capture: it starts with the marker. */
export function isCaptureMarkup(text: string): boolean {
  return text.trimStart().startsWith(CAPTURE_MARKER)
}

/**
 * The capture the clipboard holds, from its text or else its HTML; null when it holds none. The
 * text comes first: it is the capture exactly as written, where a browser may clean the HTML of
 * its head on the way, and the desktop app reads text only.
 */
export function captureFromClipboard({
  html,
  text
}: {
  html: string
  text: string
}): ClipboardCapture | null {
  // A browser may wrap copied HTML in its own `<html><body>`, so the marker is looked for inside.
  const fromHTML = html.includes(CAPTURE_MARKER) ? html : null
  const markup = isCaptureMarkup(text) ? text : fromHTML
  if (!markup) return null
  return { markup, meta: readCaptureMeta(markup) }
}
