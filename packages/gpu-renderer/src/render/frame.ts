import type { DrawView, Pass, PassItem } from '#gpu-renderer/gpu/backend'
import { TILE } from '#gpu-renderer/layout'
import type { FrameStats, FrameView, GpuSceneRenderer } from '#gpu-renderer/render/renderer'
import { tileRect, type Tile, type TileKey } from '#gpu-renderer/render/tiles'
import { imageWork, islandWork, maskWork } from '#gpu-renderer/render/work'
import type { Box, Chunk, PageScene } from '#gpu-renderer/scene/page-scene'

import type { Vector } from '@onnich/scene-graph/primitives'

// One frame:
//  1. cull chunks (page children) to the view; each draws its `lod` block (text as greek bars)
//     while its text is too small to read, else its `full` block (glyphs);
//  2. above `liveMax` instances in view, the page is drawn from a tile pyramid (512² tiles at
//     power-of-two scales, a few drawn per frame, stale ones shown until drawn again, the live
//     scene under the tiles still missing);
//  3. otherwise live, a heavy chunk from cached tiles of its own (a frozen frame);
//  4. glyph masks, islands and images for what is in view, within time budgets, the nearest size
//     standing in meanwhile.

const QUAD_FLOATS = 12
const NO_OFFSET: Vector = { x: 0, y: 0 }
/** Frozen-frame levels tried while zooming, in √2 steps out from the one wanted. */
const NEARBY_STEPS = [1, -1, 2, -2, 3, -3, 4, -4]
/** A chunk larger than this many tiles at its level is drawn live, not frozen. */
const FROZEN_MAX_TILES = 48

function overlaps(a: Box, b: Box): boolean {
  return a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY
}

function worldOf(view: FrameView): Box {
  return {
    minX: -view.panX / view.zoom,
    minY: -view.panY / view.zoom,
    maxX: (view.width / view.dpr - view.panX) / view.zoom,
    maxY: (view.height / view.dpr - view.panY) / view.zoom
  }
}

interface FrozenTiles {
  keys: TileKey[]
  level: number
}

/** One frame's passes, built from the page's chunks in view. */
class FrameBuilder {
  readonly passes: Pass[] = []
  readonly quads: number[] = []
  readonly items: PassItem[] = []
  readonly visible: Chunk[] = []
  readonly scale: number
  readonly frame: number
  readonly world: Box
  readonly zooming: boolean
  readonly liveMin: number
  readonly scope: string
  liveCost = 0
  tileRenders = 0
  pending = false
  private tileInstances = 0

  constructor(
    private readonly r: GpuSceneRenderer,
    private readonly scene: PageScene,
    private readonly view: FrameView
  ) {
    this.scale = view.zoom * view.dpr
    this.frame = r.frameNo
    this.world = worldOf(view)
    this.zooming = r.lastScale !== 0 && r.lastScale !== this.scale
    this.liveMin = this.zooming ? r.opts.motionGlyphMinPx : r.opts.glyphMinPx
    this.scope = r.entry?.scope ?? 's'
  }

  screenView(): DrawView {
    const view = this.view
    return {
      scale: this.scale,
      panX: view.panX * view.dpr,
      panY: view.panY * view.dpr,
      glyphMin: this.liveMin,
      gamma: this.r.opts.textGamma
    }
  }

  cull(): void {
    for (const ch of this.scene.chunks) {
      if (!overlaps(ch.bounds, this.world)) continue
      this.visible.push(ch)
      ch.lastUsed = this.frame
      this.liveCost += this.r.costFor(ch, this.scale, this.liveMin)
    }
  }

  private pushQuad(box: Box, slot: number) {
    this.quads.push(box.minX, box.minY, box.maxX, box.maxY, 0, 0, TILE, TILE, slot, 1, 0, 0)
  }

  /** Draws tile `t` of `chunks` into a cache slot; null when it cannot this frame. */
  private renderTile(
    tileScope: string,
    t: TileKey,
    chunks: Chunk[],
    clear: Pass['clear']
  ): Tile | null {
    const r = this.r
    const o = r.opts
    if (this.tileRenders > 0 && this.tileInstances > o.tileInstanceBudget) return null
    const blocks = chunks.map((ch) => r.blockFor(this.scene, ch, t.level, o.glyphMinPx))
    // A tile waits for its glyphs: it would be cached with greek bars.
    const greek = blocks.some(
      (b, k) => b === chunks[k].lod && chunks[k].maxEm * t.level >= o.glyphMinPx
    )
    if (greek) return null
    const old = r.tiles.tiles.get(t.key)
    const slot = r.tiles.alloc()
    if (slot < 0) return null
    if (old && r.tiles.tiles.get(t.key) === old) r.tiles.release(old.slot)
    const ranges: Array<[number, number]> = []
    for (const block of blocks) {
      block.lastUsed = this.frame
      if (!r.resident(block) || !block.gpu) continue
      ranges.push([block.gpu.first, block.count])
      this.tileInstances += block.count
    }
    const view: DrawView = {
      scale: t.level,
      panX: -t.tx * t.size * t.level,
      panY: -t.ty * t.size * t.level,
      glyphMin: o.glyphMinPx,
      gamma: o.textGamma
    }
    this.passes.push({ target: { slot }, view, clear, items: [{ ranges }] })
    const tile: Tile = {
      key: t.key,
      slot,
      level: t.level,
      scope: tileScope,
      tx: t.tx,
      ty: t.ty,
      size: t.size,
      lastUsed: this.frame,
      stale: false
    }
    r.tiles.tiles.set(t.key, tile)
    this.tileRenders++
    r.progress++
    return tile
  }

  /** Instance ranges drawing `chunks` live, runs of neighbouring blocks merged. */
  private liveRanges(chunks: Chunk[]): Array<[number, number]> {
    const r = this.r
    const ranges: Array<[number, number]> = []
    for (const ch of chunks) {
      const block = r.blockFor(this.scene, ch, this.scale, this.liveMin)
      if (block === ch.lod && ch.maxEm * this.scale >= this.liveMin) this.pending = true
      block.lastUsed = this.frame
      if (!r.resident(block) || !block.gpu) {
        this.pending = true
        continue
      }
      const last = ranges.at(-1)
      if (last && last[0] + last[1] === block.gpu.first) last[1] += block.count
      else ranges.push([block.gpu.first, block.count])
    }
    return ranges
  }

  /** The page from the tile pyramid; edited chunks are left out of tiles and drawn live on top. */
  drawTiled(): void {
    const r = this.r
    const level = 2 ** Math.ceil(Math.log2(this.scale))
    const missing: TileKey[] = []
    const shown: Array<[TileKey, Tile]> = []
    const rank = (t: TileKey) => {
      const tile = r.tiles.tiles.get(t.key)
      if (!tile) return 0
      return tile.stale ? 1 : 2
    }
    const want = r.tiles.keys(this.scope, level, this.world).toSorted((a, b) => rank(a) - rank(b))
    for (const t of want) {
      const tile = this.pyramidTile(t)
      if (!tile) {
        missing.push(t)
        continue
      }
      if (tile.stale) this.pending = true
      tile.lastUsed = this.frame
      shown.push([t, tile])
    }
    if (missing.length > 0) {
      this.pending = true
      const boxes = missing.map((t) => tileRect(t))
      const under = this.visible.filter(
        (ch) => !r.thawed.has(ch) && boxes.some((box) => overlaps(ch.bounds, box))
      )
      this.items.push({ ranges: this.liveRanges(under) })
    }
    const q0 = this.quads.length / QUAD_FLOATS
    for (const [t, tile] of shown) this.pushQuad(tileRect(t), tile.slot)
    if (shown.length > 0)
      this.items.push({ quads: [q0, shown.length], exact: level === this.scale })
    const live = this.liveRanges([...r.thawed].filter((ch) => this.visible.includes(ch)))
    if (live.length > 0) this.items.push({ ranges: live })
  }

  private pyramidTile(t: TileKey): Tile | undefined {
    const r = this.r
    const tile = r.tiles.tiles.get(t.key)
    if ((tile && !tile.stale) || this.tileRenders >= r.opts.tileBudget) return tile
    const box = tileRect(t)
    const chunks = this.visible.filter((ch) => !r.thawed.has(ch) && overlaps(ch.bounds, box))
    return this.renderTile(this.scope, t, chunks, this.view.pageColor) ?? tile
  }

  /** The page live, heavy chunks as frozen frames cached at √2 steps of scale. */
  drawLive(): void {
    const lv = 2 ** (Math.ceil(Math.log2(this.scale) * 2) / 2)
    let run: Chunk[] = []
    const flush = () => {
      if (run.length === 0) return
      this.items.push({ ranges: this.liveRanges(run) })
      run = []
    }
    for (const ch of this.visible) {
      const off = ch.frozenOffset ?? NO_OFFSET
      const frozen = this.frozen(ch, lv, off)
      if (!frozen) {
        run.push(ch)
        continue
      }
      flush()
      this.pushFrozen(frozen, off)
    }
    flush()
  }

  /** The tiles to draw a heavy chunk from, or null to draw it live. */
  private frozen(ch: Chunk, lv: number, off: Vector): FrozenTiles | null {
    const r = this.r
    const heavy = r.costFor(ch, this.scale, r.opts.glyphMinPx) >= r.opts.freezeMin
    const b = ch.bounds
    const area = (b.maxX - b.minX) * lv * (b.maxY - b.minY) * lv
    if (!heavy || r.thawed.has(ch) || area >= FROZEN_MAX_TILES * TILE * TILE) return null
    const vis: Box = {
      minX: Math.max(b.minX, this.world.minX) - off.x,
      minY: Math.max(b.minY, this.world.minY) - off.y,
      maxX: Math.min(b.maxX, this.world.maxX) - off.x,
      maxY: Math.min(b.maxY, this.world.maxY) - off.y
    }
    const chunkScope = `${this.scope}c${ch.node}`
    const found = this.nearestCovered(chunkScope, lv, vis)
    const fresh = found?.keys.every((t) => r.tiles.tiles.get(t.key)?.stale !== true) === true
    if (found && fresh && (this.zooming || found.level === lv)) return found
    const want = r.tiles.keys(chunkScope, lv, vis)
    if (this.renderFrozen(chunkScope, want, ch, off)) return { keys: want, level: lv }
    this.pending = true
    return found
  }

  /** Tiles covering `vis` at `lv`, or while zooming at the nearest level that has them all. */
  private nearestCovered(chunkScope: string, lv: number, vis: Box): FrozenTiles | null {
    const at = this.covered(chunkScope, lv, vis)
    if (at || !this.zooming) return at
    for (const step of NEARBY_STEPS) {
      const near = this.covered(chunkScope, lv * 2 ** (step / 2), vis)
      if (near) return near
    }
    return null
  }

  private covered(chunkScope: string, level: number, vis: Box): FrozenTiles | null {
    const tiles = this.r.tiles.tiles
    const keys = this.r.tiles.keys(chunkScope, level, vis)
    if (!keys.every((t) => tiles.has(t.key))) return null
    for (const t of keys) {
      const tile = tiles.get(t.key)
      if (tile) tile.lastUsed = this.frame
    }
    return { keys, level }
  }

  /** Draws the frozen frame's missing and stale tiles within the budget; true when all exist. */
  private renderFrozen(chunkScope: string, want: TileKey[], ch: Chunk, off: Vector): boolean {
    const r = this.r
    const movable = off.x === 0 && off.y === 0
    let complete = true
    for (const t of want) {
      let tile = r.tiles.tiles.get(t.key)
      if ((!tile || tile.stale) && this.tileRenders < r.opts.tileBudget && movable)
        tile = this.renderTile(chunkScope, t, [ch], [0, 0, 0, 0]) ?? tile
      if (!tile) {
        complete = false
        continue
      }
      tile.lastUsed = this.frame
      if (tile.stale) this.pending = true
    }
    return complete
  }

  private pushFrozen(frozen: FrozenTiles, off: Vector): void {
    const q0 = this.quads.length / QUAD_FLOATS
    let count = 0
    for (const t of frozen.keys) {
      const tile = this.r.tiles.tiles.get(t.key)
      if (!tile) continue
      tile.lastUsed = this.frame
      this.pushQuad(tileRect(t, off), tile.slot)
      count++
    }
    const exact = frozen.level === this.scale && off.x === 0 && off.y === 0
    this.items.push({ quads: [q0, count], exact })
  }
}

function startFrame(r: GpuSceneRenderer, t0: number): void {
  const o = r.opts
  r.frameNo++
  const frame = r.frameNo
  r.frameUploads = 0
  r.textDeadline = t0 + (r.settling() ? o.settleTextBudgetMs : o.textBudgetMs)
  r.textLaidOut = 0
  r.textMs = 0
  r.buildsDeferred = 0
  r.masks.frame = frame
  r.images.frame = frame
  r.islands.frame = frame
  r.tiles.frame = frame
}

export function drawFrame(r: GpuSceneRenderer, scene: PageScene, view: FrameView): FrameStats {
  const t0 = performance.now()
  startFrame(r, t0)
  const f = new FrameBuilder(r, scene, view)
  r.lastScale = f.scale
  f.cull()
  const tileMode = f.liveCost > r.opts.liveMax
  if (tileMode) f.drawTiled()
  else f.drawLive()

  // 4. Masks, islands and images for what is in view.
  const masks = maskWork(r, f.visible, f.scale)
  const islands = islandWork(r, scene, f.visible, f.world, f.scale, f.zooming)
  const imagesWaiting = imageWork(r, f.visible, f.scale)
  if (masks.missing > 0 || islands.missing > 0) f.pending = true
  if (masks.rasterized > 0 || islands.rasterized > 0) r.progress++
  r.flushUploads(scene)
  f.passes.push({ target: 'screen', view: f.screenView(), clear: view.pageColor, items: f.items })
  const tEncode = performance.now()
  const draws = r.submit(f.passes, f.quads)
  const t1 = performance.now()
  r.totals.tileRenders += f.tileRenders
  return {
    cpuMs: t1 - t0,
    encodeMs: t1 - tEncode,
    visibleChunks: f.visible.length,
    liveCost: f.liveCost,
    tileMode,
    tileRenders: f.tileRenders,
    draws,
    passes: f.passes.length,
    textLaidOut: r.textLaidOut,
    textMs: r.textMs,
    buildsDeferred: r.buildsDeferred,
    maskRasters: masks.rasterized,
    rasterMissing: masks.missing,
    islandRasters: islands.rasterized,
    islandMs: islands.ms,
    islandsMissing: islands.missing,
    imagesWaiting,
    uploadKB: r.frameUploads / 1024,
    pending: f.pending || r.buildsDeferred > 0
  }
}
