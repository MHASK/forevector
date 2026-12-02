/**
 * Forevector: how a canvas project is stored on a team server. A revision of a `canvas` document
 * is one gzipped JSON bundle holding the project's text files (`canvas.json`, its artboards, its
 * brand and token files) by path; its binary files (pictures, fonts) are the revision's images,
 * which the workspace keeps once for their bytes and later saves never send again. Paths name
 * where each file sits in the project's folder, so a bundle unpacks back into the same folder.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import * as v from 'valibot'

import { cloudChecksum, type PreparedCloudDocument } from '@open-pencil/cloud/client'
import { CLOUD_IMAGE_NAME_PATTERN } from '@open-pencil/cloud/contract'

/** A canvas project as the files of its folder: text by path, and binary files by path. */
export type CanvasFolder = {
  texts: Record<string, string>
  assets: Record<string, Uint8Array>
}

export const CANVAS_BUNDLE_FORMAT = 'forevector-canvas'
export const CANVAS_BUNDLE_VERSION = 1
/** The most a bundle may unpack to, so a small download cannot expand without bound. */
const MAX_BUNDLE_TEXT_BYTES = 512 * 1024 * 1024

/**
 * Whether a path stays inside the project's folder: relative, with no `..`, `.` or empty
 * segments and no backslashes, so unpacking never writes anywhere else.
 */
export function isCanvasPath(path: string): boolean {
  if (path.length === 0 || path.length > 1024 || path.includes('\\')) return false
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
}

const pathSchema = v.pipe(v.string(), v.check(isCanvasPath, 'A path inside the project'))
const bundleSchema = v.object({
  format: v.literal(CANVAS_BUNDLE_FORMAT),
  version: v.literal(CANVAS_BUNDLE_VERSION),
  texts: v.record(pathSchema, v.string()),
  /** Each binary file's image name in the revision. */
  assets: v.record(pathSchema, v.pipe(v.string(), v.regex(CLOUD_IMAGE_NAME_PATTERN)))
})
const bundleTextSchema = v.pipe(v.string(), v.parseJson(), bundleSchema)

/** The bundle a revision's stored file holds was not one this version reads. */
export class CanvasBundleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CanvasBundleError'
  }
}

/** An asset's image name: from its bytes, so the same picture is one image wherever it is used. */
export function canvasAssetName(path: string, bytes: Uint8Array): string {
  const extension = /\.[A-Za-z0-9]{1,8}$/.exec(path)?.[0].toLowerCase() ?? ''
  return `${bytesToHex(sha256(bytes)).slice(0, 40)}${extension}`
}

function sortedRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).toSorted(([a], [b]) => (a < b ? -1 : 1)))
}

/**
 * The bundle of a folder as a save sends it. The same folder always packs to the same bytes, so
 * a save of an unchanged project is known before anything is sent.
 */
export async function packCanvasBundle(folder: CanvasFolder): Promise<PreparedCloudDocument> {
  const images = new Map<string, Uint8Array>()
  const assets: Record<string, string> = {}
  for (const [path, bytes] of Object.entries(sortedRecord(folder.assets))) {
    if (!isCanvasPath(path)) throw new CanvasBundleError(`${path} is outside the project`)
    const name = canvasAssetName(path, bytes)
    assets[path] = name
    images.set(name, bytes)
  }
  for (const path of Object.keys(folder.texts)) {
    if (!isCanvasPath(path)) throw new CanvasBundleError(`${path} is outside the project`)
  }
  const text = JSON.stringify({
    format: CANVAS_BUNDLE_FORMAT,
    version: CANVAS_BUNDLE_VERSION,
    texts: sortedRecord(folder.texts),
    assets
  })
  // No time in the header, so packing the same folder twice gives the same checksum.
  const lean = gzipSync(strToU8(text), { mtime: 0 })
  return {
    lean,
    checksum: await cloudChecksum(lean),
    images: await Promise.all(
      [...images].map(async ([name, bytes]) => ({
        name,
        bytes,
        checksum: await cloudChecksum(bytes)
      }))
    )
  }
}

/** The folder a stored bundle and its downloaded images hold. */
export function unpackCanvasBundle(
  lean: Uint8Array,
  images: readonly { name: string; bytes: Uint8Array }[]
): CanvasFolder {
  let text: string
  try {
    const unpacked = gunzipSync(lean)
    if (unpacked.byteLength > MAX_BUNDLE_TEXT_BYTES) throw new Error('too large')
    text = strFromU8(unpacked)
  } catch {
    throw new CanvasBundleError('The stored canvas is not a canvas bundle')
  }
  const parsed = v.safeParse(bundleTextSchema, text)
  if (!parsed.success) {
    throw new CanvasBundleError(`The stored canvas is unreadable: ${v.summarize(parsed.issues)}`)
  }
  const byName = new Map(images.map((image) => [image.name, image.bytes]))
  const assets: Record<string, Uint8Array> = {}
  for (const [path, name] of Object.entries(parsed.output.assets)) {
    const bytes = byName.get(name)
    if (!bytes) throw new CanvasBundleError(`The stored canvas is missing ${path}`)
    assets[path] = bytes
  }
  return { texts: parsed.output.texts, assets }
}
