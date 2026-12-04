/**
 * Forevector: a document's images and video clips as `assets/<sha1>.<ext>`. The graph already
 * names each by the SHA-1 of its bytes (`computeImageHash`), so the name is the content and two
 * people adding the same image never conflict. A document saved before may hold an image under
 * another name; that one is written under its bytes' SHA-1 and its own name kept beside it.
 */
import { computeImageHash, imageHeader } from '@open-pencil/scene-graph/images'

const SHA1_NAME = /^[0-9a-f]{40}$/
/** What an asset's file name must be, which the reader checks. */
export const ASSET_FILE_NAME = /^[0-9a-f]{40}\.[a-z0-9]+$/
/** What a blob's name must be. */
export const BLOB_HASH = /^[0-9a-f]{64}$/

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif'
}

function startsWith(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) if (bytes[offset + i] !== text.charCodeAt(i)) return false
  return true
}

/** The extension an asset's bytes are written with, read from their header; `bin` if unknown. */
export function assetExtension(bytes: Uint8Array): string {
  const image = imageHeader(bytes)
  if (image) return IMAGE_EXTENSIONS[image.type] ?? 'bin'
  if (startsWith(bytes, 4, 'ftypqt')) return 'mov'
  if (startsWith(bytes, 4, 'ftyp')) return 'mp4'
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'webm'
  }
  if (startsWith(bytes, 0, '<svg') || startsWith(bytes, 0, '<?xml')) return 'svg'
  return 'bin'
}

/** The file an image is written to, and whether its graph key differs from that name. */
export function assetFileOf(key: string, bytes: Uint8Array): { file: string; ownKey: boolean } {
  const hash = SHA1_NAME.test(key) ? key : computeImageHash(bytes)
  return { file: `${hash}.${assetExtension(bytes)}`, ownKey: hash !== key }
}
