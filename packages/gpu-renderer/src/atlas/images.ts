import { Shelves, leastRecentlyUsed, type AtlasPage } from '#gpu-renderer/atlas/shelves'
import { IMAGE_FLOATS, IMAGE_PAGE } from '#gpu-renderer/layout'

// Images: each as a ≤128 px thumbnail, always resident once decoded, and at up to 1024 px on
// demand while it is drawn larger than its thumbnail, least recently used out first.

const THUMB = 128
const FULL = 1024

export interface ImageUpload {
  tier: 'thumb' | 'full'
  page: number
  x: number
  y: number
  w: number
  h: number
  source: OffscreenCanvas
}

interface Placed {
  page: number
  x: number
  y: number
  w: number
  h: number
}

interface ImageRecord {
  hash: string
  bitmap: ImageBitmap | null
  thumb: Placed | null
  full: Placed | null
  failed: boolean
}

export class ImageAtlas {
  private readonly ids = new Map<string, number>()
  private readonly list: ImageRecord[] = []
  private readonly thumbPages: Array<AtlasPage<number>> = []
  private readonly fullPages: Array<AtlasPage<number>> = []
  table = new Float32Array(256 * IMAGE_FLOATS)
  uploads: ImageUpload[] = []
  frame = 0
  dirty = true
  private readonly pending = new Set<number>()
  /** Called when a decode finishes, so a frame shows it. */
  onDecoded: (() => void) | null = null

  constructor(
    private readonly maxThumbPages: number,
    private readonly maxFullPages: number
  ) {}

  bytes(): number {
    return (this.thumbPages.length + this.fullPages.length) * IMAGE_PAGE * IMAGE_PAGE * 4
  }

  /** The image `hash`'s id, a row of the table. */
  id(hash: string): number {
    let id = this.ids.get(hash)
    if (id === undefined) {
      id = this.list.length
      this.ids.set(hash, id)
      this.list.push({ hash, bitmap: null, thumb: null, full: null, failed: false })
      if (this.table.length < this.list.length * IMAGE_FLOATS) {
        const table = new Float32Array(this.table.length * 2)
        table.set(this.table)
        this.table = table
        this.dirty = true
      }
    }
    return id
  }

  /** The hash of image `id`'s bytes. */
  hashOf(id: number): string {
    return this.list[id].hash
  }

  /** Whether a decode is under way. */
  decoding(): boolean {
    return this.pending.size > 0
  }

  /** Whether image `id` still waits to be decoded and placed. */
  waiting(id: number): boolean {
    const image = this.list[id]
    return !image.failed && !image.thumb
  }

  /** Decodes image `id` from `bytes`, once. */
  decode(id: number, bytes: Uint8Array): void {
    const image = this.list[id]
    if (image.bitmap || image.failed || this.pending.has(id)) return
    this.pending.add(id)
    void this.load(id, new Blob([new Uint8Array(bytes)]))
  }

  private async load(id: number, blob: Blob): Promise<void> {
    const image = this.list[id]
    try {
      image.bitmap = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'default'
      })
      this.placeThumb(id)
    } catch {
      image.failed = true
    } finally {
      this.pending.delete(id)
      this.onDecoded?.()
    }
  }

  private place(
    pages: Array<AtlasPage<number>>,
    w: number,
    h: number,
    maxPages: number
  ): Omit<Placed, 'w' | 'h'> | null {
    for (let p = 0; p < pages.length; p++) {
      const at = pages[p].shelves.alloc(w + 2, h + 2)
      if (at) return { page: p, ...at }
    }
    if (pages.length >= maxPages) return null
    pages.push({ shelves: new Shelves(IMAGE_PAGE), lastUsed: this.frame, holds: new Set() })
    const at = pages[pages.length - 1].shelves.alloc(w + 2, h + 2)
    return at ? { page: pages.length - 1, ...at } : null
  }

  private scaled(bitmap: ImageBitmap, max: number) {
    const s = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * s))
    const h = Math.max(1, Math.round(bitmap.height * s))
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, w, h)
    }
    return { canvas, w, h }
  }

  private placeThumb(id: number) {
    const image = this.list[id]
    if (!image.bitmap) return
    const { canvas, w, h } = this.scaled(image.bitmap, THUMB)
    const at = this.place(this.thumbPages, w, h, this.maxThumbPages)
    if (!at) return
    image.thumb = { ...at, w, h }
    this.thumbPages[at.page].holds.add(id)
    this.uploads.push({
      tier: 'thumb',
      page: at.page,
      x: at.x + 1,
      y: at.y + 1,
      w,
      h,
      source: canvas
    })
    this.writeRow(id)
  }

  /** Asks for image `id` at full size, as it is drawn larger than its thumbnail. */
  wantFull(id: number): void {
    const image = this.list[id]
    if (image.full) {
      this.fullPages[image.full.page].lastUsed = this.frame
      return
    }
    if (!image.bitmap) return
    const { canvas, w, h } = this.scaled(image.bitmap, FULL)
    let at = this.place(this.fullPages, w, h, this.maxFullPages)
    if (!at) {
      const victim = leastRecentlyUsed(this.fullPages)
      for (const other of this.fullPages[victim].holds) {
        this.list[other].full = null
        this.writeRow(other)
      }
      this.fullPages[victim].holds.clear()
      this.fullPages[victim].shelves.reset()
      at = this.place(this.fullPages, w, h, this.maxFullPages)
      if (!at) return
    }
    this.fullPages[at.page].holds.add(id)
    this.fullPages[at.page].lastUsed = this.frame
    image.full = { ...at, w, h }
    this.uploads.push({
      tier: 'full',
      page: at.page,
      x: at.x + 1,
      y: at.y + 1,
      w,
      h,
      source: canvas
    })
    this.writeRow(id)
  }

  /** Whether image `id` has its full-size copy resident. */
  hasFull(id: number): boolean {
    return this.list[id].full !== null
  }

  private writeRow(id: number) {
    const image = this.list[id]
    const T = this.table
    const o = id * IMAGE_FLOATS
    const t = image.thumb
    if (t) {
      T[o] = t.x + 1
      T[o + 1] = t.y + 1
      T[o + 2] = t.w
      T[o + 3] = t.h
      T[o + 8] = t.page + 1
    } else T[o + 8] = 0
    const f = image.full
    if (f) {
      T[o + 4] = f.x + 1
      T[o + 5] = f.y + 1
      T[o + 6] = f.w
      T[o + 7] = f.h
      T[o + 9] = f.page + 1
    } else T[o + 9] = 0
    T[o + 10] = image.bitmap ? image.bitmap.width / image.bitmap.height : 1
    this.dirty = true
  }

  /** Frees decoded bitmaps; the atlas pages keep what was placed. */
  dispose(): void {
    for (const image of this.list) image.bitmap?.close()
  }
}
