import { Shelves, leastRecentlyUsed, type AtlasPage } from '#gpu-renderer/atlas/shelves'
import { ISLAND_FLOATS, ISLAND_MAX, ISLAND_PAGE, islandLevelScale } from '#gpu-renderer/layout'
import type { Box, PageScene } from '#gpu-renderer/scene/page-scene'

import type { Canvas, CanvasKit, MallocObj } from '@onnich/canvaskit'

// Islands: layers the canvas renderer draws into textures for the GPU scene, at √2 steps of
// scale, packed on shelves into RGBA array-texture pages. Each island's row points at the level
// nearest the one wanted, so a zoom never waits for a raster. Pages are evicted least recently
// used.

export interface IslandUpload {
  page: number
  x: number
  y: number
  w: number
  h: number
  data: Uint8Array
}

interface Placed {
  page: number
  x: number
  y: number
  w: number
  h: number
  /** The scale it was drawn at, and the corner of its raster in its group's space. */
  scale: number
  x0: number
  y0: number
  /** The island's box when drawn: shown stretched over its box now until drawn again. */
  rect: Box
  /** Its content changed since: shown until drawn again. */
  stale: boolean
}

interface Held {
  scene: PageScene
  island: number
  level: number
}

/** Draws island `island` of `scene` on `canvas`, which holds the island's parent's space. */
export type IslandPainter = (canvas: Canvas, scene: PageScene, island: number) => void

export class IslandAtlas {
  readonly pages: Array<AtlasPage<Held>> = []
  private readonly states = new WeakMap<PageScene, Map<number, Map<number, Placed>>>()
  uploads: IslandUpload[] = []
  frame = 0
  private pixels: MallocObj | null = null
  readonly stats = { rasterized: 0, rasterMs: 0, evictions: 0, capped: 0, noRoom: 0 }

  constructor(
    private readonly ck: CanvasKit,
    private readonly maxPages: number,
    private readonly paint: IslandPainter
  ) {}

  bytes(): number {
    return this.pages.length * ISLAND_PAGE * ISLAND_PAGE * 4
  }

  private levelsOf(scene: PageScene, island: number): Map<number, Placed> {
    let byIsland = this.states.get(scene)
    if (!byIsland) this.states.set(scene, (byIsland = new Map()))
    let levels = byIsland.get(island)
    if (!levels) byIsland.set(island, (levels = new Map()))
    return levels
  }

  /** Marks every level of an island drawn out of date, to be drawn again. */
  markStale(scene: PageScene, island: number): void {
    for (const placed of this.states.get(scene)?.get(island)?.values() ?? []) placed.stale = true
  }

  /**
   * Hands the rasters of `from`'s islands over to `to`'s, as a page built again keeps the
   * islands that did not change: `pairs` maps an island of `from` to its island in `to`.
   */
  adopt(from: PageScene, to: PageScene, pairs: ReadonlyMap<number, number>): void {
    const old = this.states.get(from)
    if (!old) return
    const next = new Map<number, Map<number, Placed>>()
    for (const [a, b] of pairs) {
      const levels = old.get(a)
      if (levels) next.set(b, levels)
    }
    this.states.set(to, next)
    for (const page of this.pages) {
      for (const held of Array.from(page.holds)) {
        if (held.scene !== from) continue
        page.holds.delete(held)
        const b = pairs.get(held.island)
        if (b !== undefined) page.holds.add({ scene: to, island: b, level: held.level })
      }
    }
    this.states.delete(from)
  }

  has(scene: PageScene, island: number, level: number): boolean {
    return this.states.get(scene)?.get(island)?.get(level)?.stale === false
  }

  /** Whether the island has any level drawn. */
  hasAny(scene: PageScene, island: number): boolean {
    return (this.states.get(scene)?.get(island)?.size ?? 0) > 0
  }

  /** Points the island's row at its level nearest `level`, the larger on a tie. */
  show(scene: PageScene, island: number, level: number): void {
    const levels = this.states.get(scene)?.get(island)
    const T = scene.islandTable
    const o = island * ISLAND_FLOATS
    let best: number | null = null
    for (const have of levels?.keys() ?? []) {
      if (
        best === null ||
        Math.abs(have - level) < Math.abs(best - level) ||
        (Math.abs(have - level) === Math.abs(best - level) && have > best)
      )
        best = have
    }
    const placed = best === null ? undefined : levels?.get(best)
    if (!placed) {
      if (T[o + 4] !== 0) {
        T.fill(0, o, o + ISLAND_FLOATS)
        this.markRow(scene, island)
      }
      return
    }
    this.pages[placed.page].lastUsed = this.frame
    const r = placed.rect
    const u = placed.x + (r.minX - placed.x0) * placed.scale
    const v = placed.y + (r.minY - placed.y0) * placed.scale
    const du = (r.maxX - r.minX) * placed.scale
    const dv = (r.maxY - r.minY) * placed.scale
    if (
      T[o] === u &&
      T[o + 1] === v &&
      T[o + 2] === du &&
      T[o + 3] === dv &&
      T[o + 4] === placed.page + 1
    )
      return
    T[o] = u
    T[o + 1] = v
    T[o + 2] = du
    T[o + 3] = dv
    T[o + 4] = placed.page + 1
    this.markRow(scene, island)
  }

  private markRow(scene: PageScene, island: number) {
    scene.islandRowsDirty.add(island)
  }

  /** Draws the island at `level`; false when it does not fit an empty page. */
  /**
   * Draws the island at `level` into a page. 'no room' when every page holds rasters drawn this
   * frame, and 'failed' when it cannot be drawn: neither gets better by drawing the frame again.
   */
  rasterize(scene: PageScene, island: number, level: number): 'drawn' | 'no room' | 'failed' {
    const t0 = performance.now()
    const r = scene.islands[island].rect
    let scale = islandLevelScale(level)
    const span = Math.max(r.maxX - r.minX, r.maxY - r.minY)
    // Rounding out to whole texels adds up to 2, and the clear border 2 more.
    if (span * scale > ISLAND_MAX - 4) {
      scale = (ISLAND_MAX - 4) / Math.max(span, 1e-6)
      this.stats.capped++
    }
    const left = Math.floor(r.minX * scale)
    const top = Math.floor(r.minY * scale)
    const w = Math.max(1, Math.ceil(r.maxX * scale) - left)
    const h = Math.max(1, Math.ceil(r.maxY * scale) - top)
    const x0 = left / scale
    const y0 = top / scale
    const data = this.draw(scene, island, w, h, scale, x0, y0)
    if (!data) return 'failed'
    const at = this.place(w + 2, h + 2)
    if (!at) {
      this.stats.noRoom++
      return 'no room'
    }
    const page = this.pages[at.page]
    page.holds.add({ scene, island, level })
    page.lastUsed = this.frame
    // The raster has a clear texel all round, so sampling just past its edge draws nothing.
    this.uploads.push({ page: at.page, x: at.x, y: at.y, w: w + 2, h: h + 2, data })
    this.levelsOf(scene, island).set(level, {
      page: at.page,
      x: at.x + 1,
      y: at.y + 1,
      w,
      h,
      scale,
      x0,
      y0,
      rect: { ...r },
      stale: false
    })
    this.stats.rasterized++
    this.stats.rasterMs += performance.now() - t0
    return 'drawn'
  }

  private draw(
    scene: PageScene,
    island: number,
    w: number,
    h: number,
    scale: number,
    x0: number,
    y0: number
  ): Uint8Array | null {
    const ck = this.ck
    this.pixels ??= ck.Malloc(Uint8Array, (ISLAND_MAX + 2) * (ISLAND_MAX + 2) * 4)
    const surface = ck.MakeRasterDirectSurface(
      {
        width: w + 2,
        height: h + 2,
        colorType: ck.ColorType.RGBA_8888,
        alphaType: ck.AlphaType.Premul,
        colorSpace: ck.ColorSpace.SRGB
      },
      this.pixels,
      (w + 2) * 4
    )
    if (!surface) return null
    try {
      const canvas = surface.getCanvas()
      canvas.clear(ck.TRANSPARENT)
      canvas.translate(1, 1)
      canvas.scale(scale, scale)
      canvas.translate(-x0, -y0)
      canvas.concat(scene.islands[island].toGroup)
      this.paint(canvas, scene, island)
      surface.flush()
    } finally {
      surface.delete()
    }
    const bytes = this.pixels.toTypedArray()
    return new Uint8Array(bytes.buffer, bytes.byteOffset, (w + 2) * (h + 2) * 4).slice()
  }

  private place(w: number, h: number): { page: number; x: number; y: number } | null {
    for (let p = 0; p < this.pages.length; p++) {
      const at = this.pages[p].shelves.alloc(w, h)
      if (at) return { page: p, ...at }
    }
    let page: number
    if (this.pages.length < this.maxPages) {
      this.pages.push({ shelves: new Shelves(ISLAND_PAGE), lastUsed: this.frame, holds: new Set() })
      page = this.pages.length - 1
    } else {
      page = this.evictPage()
      if (page < 0) return null
    }
    const at = this.pages[page].shelves.alloc(w, h)
    return at ? { page, ...at } : null
  }

  /** Empties the least recently used page not drawn from this frame; -1 when all are. */
  private evictPage(): number {
    const victim = leastRecentlyUsed(this.pages)
    const page = this.pages[victim]
    if (page.lastUsed === this.frame) return -1
    const touched = new Map<PageScene, Set<number>>()
    for (const held of page.holds) {
      this.states.get(held.scene)?.get(held.island)?.delete(held.level)
      let islands = touched.get(held.scene)
      if (!islands) touched.set(held.scene, (islands = new Set()))
      islands.add(held.island)
    }
    page.holds.clear()
    page.shelves.reset()
    page.lastUsed = this.frame
    this.stats.evictions++
    // Rows pointing into the emptied page move to another level, or to nothing.
    for (const [scene, islands] of touched) {
      for (const island of islands) this.show(scene, island, scene.islandWanted[island] ?? 0)
    }
    return victim
  }

  /** Forgets a scene's islands, as when it is rebuilt. Their texels are freed as pages turn over. */
  forget(scene: PageScene): void {
    this.states.delete(scene)
    for (const page of this.pages) {
      for (const held of page.holds) if (held.scene === scene) page.holds.delete(held)
    }
  }

  dispose(): void {
    if (this.pixels) this.ck.Free(this.pixels)
    this.pixels = null
  }
}
