import { bytesToHex } from '@noble/hashes/utils.js'

import type { NodeChange } from '@onnich/kiwi/fig/codec'

import { forEachImageReference, nameImagesForFigma } from '../node-change/images'

/**
 * Clipboard recipients cannot fetch images from an Onnich source file, so the images the
 * pasted records use travel with them as blobs, each once, under the name Figma reads them by.
 */
export function embedClipboardImages(
  changes: NodeChange[],
  blobs: Uint8Array[],
  images: ReadonlyMap<string, Uint8Array>
): void {
  const names = nameImagesForFigma(changes, images)
  const bytesByName = new Map<string, Uint8Array>()
  for (const [name, bytes] of images) bytesByName.set(names.get(name) ?? name, bytes)
  const indexes = new Map<string, number>()
  forEachImageReference(changes, (image) => {
    if (image.hash === undefined) return
    const name = typeof image.hash === 'string' ? image.hash : bytesToHex(image.hash)
    const bytes = bytesByName.get(name)
    if (!bytes) return
    let index = indexes.get(name)
    if (index === undefined) {
      index = blobs.length
      blobs.push(bytes)
      indexes.set(name, index)
    }
    image.dataBlob = index
  })
}

/**
 * The images clipboard records carry as blobs (`embedClipboardImages`, Figma's own
 * copies), by name, so a paste keeps them instead of asking a source file it cannot reach.
 */
export function clipboardImages(
  changes: readonly NodeChange[],
  blobs: readonly Uint8Array[]
): Map<string, Uint8Array> {
  const images = new Map<string, Uint8Array>()
  forEachImageReference(changes, (image) => {
    if (image.hash === undefined || image.dataBlob === undefined) return
    // A file's blob index can point past its blobs.
    const bytes = blobs[image.dataBlob] as Uint8Array | undefined
    if (!bytes) return
    images.set(typeof image.hash === 'string' ? image.hash : bytesToHex(image.hash), bytes)
  })
  return images
}
