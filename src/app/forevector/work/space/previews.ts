/**
 * Forevector: file previews, in a second document per space that travels peer to peer only, so
 * the team server holds no image data. A preview is a WebP of at most 48 KB, named by its
 * SHA-256; each file keeps its newest one.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import type * as Y from 'yjs'

import { WORK_PREVIEWS_ROOT } from './schema'

/** The largest preview a space keeps. */
export const PREVIEW_MAX_BYTES = 48 * 1024

const LATIN1 = new TextDecoder('latin1')
const ascii = (bytes: Uint8Array, from: number, length: number) =>
  LATIN1.decode(bytes.subarray(from, from + length))

/** Whether `bytes` are a WebP image a space keeps: RIFF…WEBP, within the cap. */
export function isPreviewImage(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes.byteLength <= PREVIEW_MAX_BYTES &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WEBP'
  )
}

/** The name a preview goes by: its SHA-256, hex. */
export function previewHash(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes))
}

export function previewsOf(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(WORK_PREVIEWS_ROOT)
}

/** A preview's bytes, when this copy holds a valid one by that hash. */
export function readPreview(doc: Y.Doc, hash: string): Uint8Array | undefined {
  const bytes = previewsOf(doc).get(hash)
  return bytes instanceof Uint8Array && isPreviewImage(bytes) ? bytes : undefined
}

/** The hashes a transaction on the previews document added or removed. */
export function changedPreviews(doc: Y.Doc, transaction: Y.Transaction): string[] {
  const previews: unknown = previewsOf(doc)
  for (const [type, keys] of transaction.changed) {
    if (type === previews) return [...keys].filter((key) => key !== null)
  }
  return []
}
