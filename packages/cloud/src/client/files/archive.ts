import { CLOUD_IMAGE_NAME_PATTERN } from '#cloud/contract'

import {
  readStreamBytes,
  readZipDirectory,
  zipEntryContents,
  zipStream,
  type ZipEntry,
  type ZipStreamEntry
} from '@open-pencil/fig'

/** Where a `.fig` archive keeps its images, each under the name its paints refer to. */
const IMAGE_ENTRY_PREFIX = 'images/'

/** Forevector: where a `.fig` archive keeps the video clips its video paints play. */
const VIDEO_ENTRY_PREFIX = 'videos/'

/**
 * Forevector: what a clip's stored name starts with, so a revision's stored images say which go
 * back under `videos/`. An image whose own name starts with it stays inside the file, so the
 * stored names never mix the two up.
 */
const CLIP_NAME_PREFIX = 'video.'

/** An image a `.fig` archive holds, as Cloud stores it apart from the file. */
export type CloudDocumentImage = { name: string; bytes: Uint8Array }

function archiveEntry(bytes: Uint8Array, entry: ZipEntry): ZipStreamEntry {
  return { name: entry.name, data: zipEntryContents(bytes, entry), deflate: entry.method !== 0 }
}

/**
 * The name Cloud stores an archive entry under apart from the file: an image's own name, or a
 * clip's with `CLIP_NAME_PREFIX`. Null for an entry that stays inside: anything else, an image
 * whose name could pass for a clip's, and a name Cloud does not take.
 */
function storedName(entryName: string): string | null {
  let name: string | null = null
  if (entryName.startsWith(IMAGE_ENTRY_PREFIX)) {
    name = entryName.slice(IMAGE_ENTRY_PREFIX.length)
    if (name.startsWith(CLIP_NAME_PREFIX)) return null
  } else if (entryName.startsWith(VIDEO_ENTRY_PREFIX)) {
    name = `${CLIP_NAME_PREFIX}${entryName.slice(VIDEO_ENTRY_PREFIX.length)}`
  }
  return name && CLOUD_IMAGE_NAME_PATTERN.test(name) ? name : null
}

/** Where an image Cloud stored apart goes back in the archive. */
function entryName(stored: string): string {
  return stored.startsWith(CLIP_NAME_PREFIX)
    ? `${VIDEO_ENTRY_PREFIX}${stored.slice(CLIP_NAME_PREFIX.length)}`
    : `${IMAGE_ENTRY_PREFIX}${stored}`
}

/**
 * The archive without its images, and the images, as views of `bytes`. A file that is not a zip
 * archive, or holds no images, comes back whole; an image under a name Cloud does not store
 * apart stays inside. Forevector: video clips are stored apart as images are, once per
 * workspace, under names that put them back under `videos/`.
 */
export async function splitCloudDocument(
  bytes: Uint8Array
): Promise<{ lean: Uint8Array; images: CloudDocumentImage[] }> {
  const entries = readZipDirectory(bytes)
  if (!entries) return { lean: bytes, images: [] }
  const images: CloudDocumentImage[] = []
  const rest: ZipStreamEntry[] = []
  for (const entry of entries) {
    const name = storedName(entry.name)
    // An empty image, or one under a name Cloud does not take, stays inside the file.
    if (name && entry.size > 0) {
      images.push({ name, bytes: zipEntryContents(bytes, entry) })
    } else rest.push(archiveEntry(bytes, entry))
  }
  if (images.length === 0) return { lean: bytes, images }
  return { lean: await readStreamBytes(zipStream(rest)), images }
}

/** The archive with its images put back under their names; the lean archive when there are none. */
export async function assembleCloudDocument(
  lean: Uint8Array,
  images: CloudDocumentImage[]
): Promise<Uint8Array> {
  const entries = images.length === 0 ? null : readZipDirectory(lean)
  if (!entries) return lean
  return readStreamBytes(
    zipStream([
      ...entries.map((entry) => archiveEntry(lean, entry)),
      ...images.map((image) => ({ name: entryName(image.name), data: image.bytes }))
    ])
  )
}
