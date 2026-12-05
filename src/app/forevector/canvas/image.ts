/**
 * Placing images, as Figma's Place image (⇧⌘K) and dropping files do: each image goes into the
 * artboard under it, or the selected one, at its own size but no wider than the artboard. It is
 * kept in the page as a data URL, so the page works wherever it is opened; a large photo is
 * scaled down and re-encoded first, so the page stays small.
 */
import { isVideoFile } from '@onnich/scene-graph/images'
import type { Vector } from '@onnich/scene-graph/primitives'
import { extractImageFilesFromClipboard, filterCanvasFiles } from '@onnich/vue/canvas/drop'

import { fvMessages } from '@/app/forevector/messages'
import { toast } from '@/app/shell/ui'

import { imageOnBoard, type PlacedImage } from './draw'
import { boardHolding } from './drawing'
import { SHAPE } from './inspect'
import { boardSpec, camera, pageBoards, selectedBoard, viewportSize } from './state'

/** The longest side an embedded image keeps, and the file size past which it is re-encoded. */
const LONGEST = 2048
const LARGE = 1_500_000
/** Each further image of a drop is placed this much lower and to the right. */
const CASCADE = 20

function readAsDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // Read as a data URL, the result is a string.
    reader.addEventListener('load', () => resolve(reader.result as string))
    reader.addEventListener('error', () => reject(reader.error ?? new Error('unreadable')))
    reader.readAsDataURL(blob)
  })
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', () => reject(new Error('undecodable')))
    image.src = src
  })
}

/** The image's data URL and size, scaled down and re-encoded when it is large. */
export async function readImage(file: File): Promise<PlacedImage> {
  const original = await readAsDataURL(file)
  const image = await decode(original)
  const w = image.naturalWidth || 100
  const h = image.naturalHeight || 100
  const name = file.name.replace(/\.[^.]+$/, '') || 'Image'
  const vector = file.type === 'image/svg+xml' || file.type === 'image/gif'
  const scale = Math.min(1, LONGEST / Math.max(w, h))
  if (vector || (scale === 1 && file.size <= LARGE)) return { src: original, name, w, h }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { src: canvas.toDataURL('image/webp', 0.9), name, w, h }
}

/** The pictures among files: artboards embed images, and leave the video clips the editor plays. */
function imageFiles(files: FileList | null): File[] {
  return filterCanvasFiles(files).filter((file) => !isVideoFile(file))
}

/** An image's size on an artboard: its own, made to fit the artboard's width. */
export function fitted(image: { w: number; h: number }, width: number): { w: number; h: number } {
  const scale = Math.min(1, width / image.w)
  return { w: Math.round(image.w * scale), h: Math.round(image.h * scale) }
}

/** Places the files' images on the artboard, the first centered on `at` (artboard coordinates). */
export async function placeImages(files: File[], board: string, at: Vector): Promise<void> {
  const spec = boardSpec(board)
  if (!spec) return
  for (const [index, file] of files.entries()) {
    const image = await readImage(file).catch(() => null)
    if (!image) {
      toast.error(fvMessages.imageUnreadable)
      continue
    }
    const size = fitted(image, spec.w)
    const offset = index * CASCADE
    imageOnBoard(board, { x: at.x + offset, y: at.y + offset }, { ...image, ...size })
  }
}

/** Whether a drag carries files, so the canvas takes the drop instead of the page. */
export function carriesFiles(event: DragEvent): boolean {
  return [...(event.dataTransfer?.types ?? [])].includes('Files')
}

/** Files dropped in an artboard's frame, at that point of the artboard. */
export function dropOnBoard(event: DragEvent, board: string): void {
  const files = imageFiles(event.dataTransfer?.files ?? null)
  if (files.length === 0) return
  event.preventDefault()
  void placeImages(files, board, { x: event.clientX, y: event.clientY })
}

/** Files dropped on the canvas, at a point of it: into the artboard there, if there is one. */
export function dropOnCanvas(event: DragEvent, at: Vector): void {
  const files = imageFiles(event.dataTransfer?.files ?? null)
  if (files.length === 0) return
  event.preventDefault()
  const board = pageBoards.value.findLast((name) => {
    const spec = boardSpec(name)
    return (
      !!spec &&
      at.x >= spec.x &&
      at.x <= spec.x + spec.w &&
      at.y >= spec.y &&
      at.y <= spec.y + spec.h
    )
  })
  const spec = board ? boardSpec(board) : null
  if (!board || !spec) {
    void imageBoards(files, at)
    return
  }
  void placeImages(files, board, { x: at.x - spec.x, y: at.y - spec.y })
}

/** Images dropped on the empty canvas: each an artboard of its own, as Figma places them there. */
async function imageBoards(files: File[], at: Vector): Promise<void> {
  for (const [index, file] of files.entries()) {
    const image = await readImage(file).catch(() => null)
    if (!image) {
      toast.error(fvMessages.imageUnreadable)
      continue
    }
    const node = document.createElement('img')
    node.setAttribute(SHAPE, 'image')
    node.setAttribute('src', image.src)
    node.setAttribute('alt', image.name)
    node.setAttribute(
      'style',
      `display: block; width: ${image.w}px; height: ${image.h}px; object-fit: cover; position: absolute; left: 0px; top: 0px;`
    )
    const offset = index * CASCADE
    const rect = {
      x: at.x - image.w / 2 + offset,
      y: at.y - image.h / 2 + offset,
      w: image.w,
      h: image.h
    }
    boardHolding(image.name, rect, node.outerHTML)
  }
}

/**
 * Places images in the selected artboard, or the first on the page: centered where the view is,
 * if that is inside it, else in its middle.
 */
function placeInView(files: File[]): void {
  const board = selectedBoard.value ?? pageBoards.value[0]
  const spec = board ? boardSpec(board) : null
  if (!board || !spec) {
    toast.info(fvMessages.placeInArtboard)
    return
  }
  const { x, y, zoom } = camera.value
  const view = {
    x: x + viewportSize.value.width / zoom / 2 - spec.x,
    y: y + viewportSize.value.height / zoom / 2 - spec.y
  }
  const inside = view.x >= 0 && view.x <= spec.w && view.y >= 0 && view.y <= spec.h
  void placeImages(files, board, inside ? view : { x: spec.w / 2, y: spec.h / 2 })
}

/** Place image (⇧⌘K): picks image files and places them. */
export function pickImages(): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*,.svg'
  input.multiple = true
  input.addEventListener('change', () => {
    const files = imageFiles(input.files)
    if (files.length > 0) placeInView(files)
  })
  input.click()
}

/** An image pasted from the clipboard, outside a text field, is placed as a dropped one is. */
export function pasteImages(event: ClipboardEvent): void {
  const target = event.target as HTMLElement | null
  if (
    target?.isContentEditable ||
    target?.localName === 'input' ||
    target?.localName === 'textarea'
  )
    return
  const files = extractImageFilesFromClipboard(event)
  if (files.length === 0) return
  event.preventDefault()
  placeInView(files)
}
