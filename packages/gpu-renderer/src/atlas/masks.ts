import { Shelves, leastRecentlyUsed, type AtlasPage } from '#gpu-renderer/atlas/shelves'
import { BUCKETS, bucketPx, MASK_ENTRY_FLOATS, MASK_PAGE } from '#gpu-renderer/layout'
import type { GlyphKeys } from '#gpu-renderer/scene/text'

import type { Vector } from '@onnich/scene-graph/primitives'

// Glyph masks: coverage rasterized per (glyph, size bucket) from the font's outlines with Canvas
// 2D, glyphs up to 48 px in 4 horizontal subpixel variants, packed on shelves into R8 array-texture
// pages. A lookup table (key × bucket → entry) lets the vertex shader find a glyph's mask for the
// size it is drawn at; a missing bucket points at the nearest one rasterized, so a zoom never
// waits. Pages are evicted least recently used.

const SUBPIXEL = 4

export interface MaskUpload {
  page: number
  x: number
  y: number
  w: number
  h: number
  data: Uint8Array
}

interface MaskEntry {
  page: number
  x: number
  y: number
  w: number
  h: number
  ox: number
  oy: number
  bpx: number
  variants: number
  slotW: number
}

type Box = [number, number, number, number]

export class MaskAtlas {
  readonly pages: Array<AtlasPage<number>> = []
  private readonly entries = new Map<number, MaskEntry>()
  readonly byKey = new Map<number, Set<number>>()
  table = new Float32Array(0)
  private tableKeys = 0
  /** Whether the table outgrew what was uploaded, so all of it is due. */
  tableGrew = false
  readonly dirtyRows = new Set<number>()
  uploads: MaskUpload[] = []
  frame = 0
  private readonly canvas = new OffscreenCanvas(1024, 1024)
  private readonly ctx: OffscreenCanvasRenderingContext2D
  private readonly outlines = new Map<number, { path: Path2D; box: Box } | null>()
  readonly stats = { rasterized: 0, rasterMs: 0, evictions: 0 }

  constructor(
    private readonly keys: GlyphKeys,
    private readonly maxPages: number
  ) {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('No 2D context for glyph masks')
    this.ctx = ctx
  }

  bytes(): number {
    return this.pages.length * MASK_PAGE * MASK_PAGE
  }

  /** Grows the table to hold every key; true when it grew. */
  growTable(): boolean {
    const need = this.keys.list.length
    if (need <= this.tableKeys) return false
    const cap = Math.max(1024, 1 << Math.ceil(Math.log2(need)))
    const table = new Float32Array(cap * BUCKETS * MASK_ENTRY_FLOATS)
    table.set(this.table)
    this.table = table
    this.tableKeys = cap
    this.tableGrew = true
    return true
  }

  has(key: number, bucket: number): boolean {
    return this.entries.has(key * BUCKETS + bucket)
  }

  /** Whether `key` has a mask at `bucket`, marking its page used this frame. */
  use(key: number, bucket: number): boolean {
    const entry = this.entries.get(key * BUCKETS + bucket)
    if (!entry) return false
    if (entry.page >= 0) this.pages[entry.page].lastUsed = this.frame
    return true
  }

  /** Ensures `key` has a mask at `bucket`; true when it has one now. */
  ensure(key: number, bucket: number): boolean {
    const slot = key * BUCKETS + bucket
    const entry = this.entries.get(slot)
    if (entry) {
      if (entry.page >= 0) this.pages[entry.page].lastUsed = this.frame
      return true
    }
    this.rasterize(key, bucket)
    return this.entries.has(slot)
  }

  /** Marks the pages `key`'s masks are on as used this frame. */
  touch(key: number): void {
    for (const bucket of this.byKey.get(key) ?? []) {
      const entry = this.entries.get(key * BUCKETS + bucket)
      if (entry && entry.page >= 0) this.pages[entry.page].lastUsed = this.frame
    }
  }

  private outline(key: number): { path: Path2D; box: Box } | null {
    if (this.outlines.has(key)) return this.outlines.get(key) ?? null
    const { source, glyph } = this.keys.list[key]
    const commands = source.outline(glyph, 1000)
    let made: { path: Path2D; box: Box } | null = null
    if (commands && commands.length > 0) {
      const path = new Path2D()
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
      const see = (x: number | undefined, y: number | undefined) => {
        if (x === undefined || y === undefined) return
        box[0] = Math.min(box[0], x)
        box[1] = Math.min(box[1], y)
        box[2] = Math.max(box[2], x)
        box[3] = Math.max(box[3], y)
      }
      for (const c of commands) {
        const x = c.x ?? 0
        const y = c.y ?? 0
        if (c.type === 'M') path.moveTo(x, y)
        else if (c.type === 'L') path.lineTo(x, y)
        else if (c.type === 'Q') path.quadraticCurveTo(c.x1 ?? 0, c.y1 ?? 0, x, y)
        else if (c.type === 'C')
          path.bezierCurveTo(c.x1 ?? 0, c.y1 ?? 0, c.x2 ?? 0, c.y2 ?? 0, x, y)
        else if (c.type === 'Z') path.closePath()
        see(c.x, c.y)
        see(c.x1, c.y1)
        see(c.x2, c.y2)
      }
      if (Number.isFinite(box[0])) made = { path, box }
    }
    this.outlines.set(key, made)
    return made
  }

  private rasterize(key: number, bucket: number) {
    const t0 = performance.now()
    const bpx = bucketPx(bucket)
    const outline = this.outline(key)
    if (!outline) {
      // A glyph without an outline (a space): an entry drawing nothing.
      this.install(key, bucket, null, 0, 0, { ox: 0, oy: 0, bpx, variants: 1, slotW: 0, w: 0 })
      return
    }
    const scale = bpx / 1000
    const [x0, y0, x1, y1] = outline.box
    const ox = Math.floor(x0 * scale) - 1
    const oy = Math.floor(y0 * scale) - 1
    const w = Math.ceil(x1 * scale) - ox + 2
    const h = Math.ceil(y1 * scale) - oy + 2
    const variants = bpx <= 48 ? SUBPIXEL : 1
    const slotW = w + 1
    const totalW = slotW * variants
    if (totalW > 1024 || h > 1024) return
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, totalW, h)
    ctx.fillStyle = '#fff'
    for (let v = 0; v < variants; v++) {
      ctx.setTransform(scale, 0, 0, scale, v * slotW - ox + v / variants, -oy)
      ctx.fill(outline.path)
    }
    const rgba = ctx.getImageData(0, 0, totalW, h).data
    const a8 = new Uint8Array(totalW * h)
    for (let i = 0; i < a8.length; i++) a8[i] = rgba[i * 4 + 3]
    this.install(key, bucket, a8, totalW, h, { ox, oy, bpx, variants, slotW, w })
    this.stats.rasterized++
    this.stats.rasterMs += performance.now() - t0
  }

  private install(
    key: number,
    bucket: number,
    a8: Uint8Array | null,
    totalW: number,
    h: number,
    shape: { ox: number; oy: number; bpx: number; variants: number; slotW: number; w: number }
  ) {
    const slot = key * BUCKETS + bucket
    let page = -1
    let at: Vector | null = null
    if (a8) {
      for (let p = 0; p < this.pages.length && !at; p++) {
        at = this.pages[p].shelves.alloc(totalW + 1, h + 1)
        if (at) page = p
      }
      if (!at) {
        if (this.pages.length < this.maxPages) {
          this.pages.push({
            shelves: new Shelves(MASK_PAGE),
            lastUsed: this.frame,
            holds: new Set()
          })
          page = this.pages.length - 1
        } else {
          page = this.evictPage()
        }
        at = this.pages[page].shelves.alloc(totalW + 1, h + 1)
        if (!at) return
      }
      this.uploads.push({ page, x: at.x, y: at.y, w: totalW, h, data: a8 })
      this.pages[page].holds.add(slot)
      this.pages[page].lastUsed = this.frame
    }
    this.entries.set(slot, { page, x: at?.x ?? 0, y: at?.y ?? 0, h, ...shape })
    let buckets = this.byKey.get(key)
    if (!buckets) this.byKey.set(key, (buckets = new Set()))
    buckets.add(bucket)
    this.refreshRow(key)
  }

  private evictPage(): number {
    const victim = leastRecentlyUsed(this.pages)
    const page = this.pages[victim]
    for (const slot of page.holds) {
      this.entries.delete(slot)
      const key = Math.floor(slot / BUCKETS)
      this.byKey.get(key)?.delete(slot % BUCKETS)
      this.refreshRow(key)
    }
    page.holds.clear()
    page.shelves.reset()
    page.lastUsed = this.frame
    this.stats.evictions++
    return victim
  }

  /** Rewrites a key's lookup row: each bucket points at its own entry or the nearest present. */
  private refreshRow(key: number) {
    if (key >= this.tableKeys) this.growTable()
    const T = this.table
    const have = [...(this.byKey.get(key) ?? [])].sort((a, b) => a - b)
    for (let b = 0; b < BUCKETS; b++) {
      const o = (key * BUCKETS + b) * MASK_ENTRY_FLOATS
      if (have.length === 0) {
        T.fill(0, o, o + MASK_ENTRY_FLOATS)
        continue
      }
      // The nearest present bucket, the larger on a tie: scaling down stays sharp.
      let best = have[0]
      for (const h of have) {
        const closer = Math.abs(h - b) < Math.abs(best - b)
        if (closer || (Math.abs(h - b) === Math.abs(best - b) && h > best)) best = h
      }
      const e = this.entries.get(key * BUCKETS + best)
      if (!e) continue
      T[o] = e.x
      T[o + 1] = e.y
      T[o + 2] = e.w
      T[o + 3] = e.h
      T[o + 4] = e.ox
      T[o + 5] = e.oy
      T[o + 6] = e.bpx
      // page + 1 (0 draws nothing), variants × 64, slot width × 4096.
      T[o + 7] = e.page < 0 ? 0 : e.page + 1 + e.variants * 64 + e.slotW * 4096
    }
    this.dirtyRows.add(key)
  }
}
