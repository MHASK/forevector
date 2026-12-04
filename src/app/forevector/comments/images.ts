/**
 * Forevector: pictures in comments (pen.dev parity, Wave 1 item 1.5). A picture pasted, dropped
 * or picked in a comment's composer is shrunk to fit, so an agent can be shown it whole over MCP,
 * and its bytes go among the document's images under their hash, as a paint image's do: they
 * travel with the `.fig` file and through a room (`layerImageHashes` counts the comments' images
 * on the document node). The comment keeps only the reference.
 */
import { filename } from 'pathe/utils'

import type { CommentImage, SceneGraph } from '@open-pencil/scene-graph'
import { MAX_COMMENT_IMAGES } from '@open-pencil/scene-graph/comments'
import { computeImageHash, imageMimeType, isSVGFile } from '@open-pencil/scene-graph/images'

import {
  createImagePreviewURL,
  prepareImageAttachment,
  rasterizeSVGAttachment,
  revokeImagePreviewURL
} from '@/app/ai/attachment/image/prepare'
import type { ImageAttachmentMediaType } from '@/app/ai/attachment/image/types'

/**
 * The most bytes one picture keeps: an agent reads it as one MCP image, which a result of
 * 900 KB of Base64 holds (`packages/mcp/src/result.ts`).
 */
export const COMMENT_IMAGE_MAX_BYTES = 600_000

/** A picture ready to send with a comment, shown in the composer until then. */
export interface CommentImageDraft {
  readonly id: string
  readonly data: Uint8Array
  readonly width: number
  readonly height: number
  readonly name: string
  readonly previewURL: string
}

/** One way to shrink a picture: its longest edge, and the type it is written as. */
export interface CommentImageAttempt {
  readonly edge: number
  readonly type: ImageAttachmentMediaType
}

/** Photos and pictures too large in their own type are written as JPEGs. */
const jpegFallback: CommentImageAttempt[] = [
  { edge: 1200, type: 'image/jpeg' },
  { edge: 800, type: 'image/jpeg' }
]

/**
 * How a picture of `type` is shrunk until it fits, in order: its own type at smaller and smaller
 * sizes, which keeps a screenshot's text sharp, then as a JPEG, which a photo fits as.
 */
export function commentImageAttempts(type: ImageAttachmentMediaType): CommentImageAttempt[] {
  const own = [1600, 1200, 900].map((edge) => ({ edge, type }))
  return type === 'image/jpeg' ? [...own, { edge: 640, type }] : [...own, ...jpegFallback]
}

export class CommentImageTooLargeError extends Error {
  constructor() {
    super('The image is too large to attach.')
    this.name = 'CommentImageTooLargeError'
  }
}

function asType(file: File, type: ImageAttachmentMediaType): File {
  return file.type === type ? file : new File([file], file.name, { type })
}

/** Shrinks `file` until it fits a comment; throws when even the smallest try is too large. */
export async function prepareCommentImage(file: File): Promise<CommentImageDraft> {
  const source = isSVGFile(file) ? await rasterizeSVGAttachment(file) : file
  const type: ImageAttachmentMediaType =
    source.type === 'image/jpeg' || source.type === 'image/webp' ? source.type : 'image/png'
  for (const attempt of commentImageAttempts(type)) {
    const prepared = await prepareImageAttachment(asType(source, attempt.type), attempt.edge)
    if (prepared.data.byteLength > COMMENT_IMAGE_MAX_BYTES) continue
    return {
      id: crypto.randomUUID(),
      data: prepared.data,
      width: prepared.width,
      height: prepared.height,
      name: filename(file.name) ?? file.name,
      previewURL: createImagePreviewURL(prepared.blob)
    }
  }
  throw new CommentImageTooLargeError()
}

/** How many of `files` may still be added beside `held` pictures. */
export function commentImageRoom(held: number): number {
  return Math.max(0, MAX_COMMENT_IMAGES - held)
}

export function releaseCommentImageDrafts(drafts: readonly CommentImageDraft[]): void {
  for (const draft of drafts) revokeImagePreviewURL(draft.previewURL)
}

/**
 * Puts the drafts' bytes among the document's images and returns what the comment keeps of
 * them. The same picture twice is kept once, as images are named by their bytes.
 */
export function keepCommentImages(
  graph: SceneGraph,
  drafts: readonly Pick<CommentImageDraft, 'data' | 'width' | 'height' | 'name'>[]
): CommentImage[] {
  return drafts.slice(0, MAX_COMMENT_IMAGES).map((draft) => {
    const hash = computeImageHash(draft.data)
    if (!graph.images.has(hash)) graph.images.set(hash, draft.data)
    return { hash, width: draft.width, height: draft.height, name: draft.name }
  })
}

/** A comment picture's bytes as a Blob to show, or null while they have not arrived. */
export function commentImageBlob(graph: SceneGraph, hash: string): Blob | null {
  const data = graph.images.get(hash)
  return data ? new Blob([data.slice()], { type: imageMimeType(data) }) : null
}

/** A comment picture as a file, as the chat attaches it for the agent; null while it is missing. */
export function commentImageFile(graph: SceneGraph, image: CommentImage): File | null {
  const data = graph.images.get(image.hash)
  if (!data) return null
  const type = imageMimeType(data)
  const extension = type.split('/')[1] ?? 'png'
  const base = image.name?.trim() || `comment-image-${image.hash.slice(0, 8)}`
  const name = /\.[a-z0-9]+$/i.test(base) ? base : `${base}.${extension}`
  return new File([data.slice()], name, { type })
}
