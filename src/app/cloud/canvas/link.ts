/**
 * Forevector: the address of a canvas project stored on a team server. It names the server by
 * its address, so the link works on any device signed in to that server, and the document by ID:
 * `/canvas?server=<server address>&cloud=<document ID>`.
 */
import * as v from 'valibot'

import { normalizeCloudServerURL } from '../servers/address'

export const CANVAS_SERVER_PARAM = 'server'
export const CANVAS_DOCUMENT_PARAM = 'cloud'

/** A canvas link: the server's address and the document. */
export type CloudCanvasLink = { server: string; documentId: string }

const documentIdSchema = v.pipe(v.string(), v.uuid())

/** The path and query that open a stored canvas, on this app's origin. */
export function cloudCanvasPath(link: CloudCanvasLink): string {
  const query = new URLSearchParams({
    [CANVAS_SERVER_PARAM]: link.server,
    [CANVAS_DOCUMENT_PARAM]: link.documentId
  })
  return `/canvas?${query}`
}

/** The full address of a stored canvas, to copy and send. */
export function cloudCanvasURL(link: CloudCanvasLink, origin = globalThis.location.origin): string {
  return new URL(cloudCanvasPath(link), origin).href
}

/**
 * The canvas a route's query names, or null when it names none or names it wrongly. Takes the
 * query as vue-router gives it, where a key may repeat.
 */
export function cloudCanvasLinkOf(
  query: Readonly<Record<string, unknown>>
): CloudCanvasLink | null {
  const first = (value: unknown) => (Array.isArray(value) ? value[0] : value)
  const server = first(query[CANVAS_SERVER_PARAM])
  const documentId = v.safeParse(documentIdSchema, first(query[CANVAS_DOCUMENT_PARAM]))
  if (typeof server !== 'string' || !documentId.success) return null
  const url = normalizeCloudServerURL(server)
  return url ? { server: url, documentId: documentId.output } : null
}
