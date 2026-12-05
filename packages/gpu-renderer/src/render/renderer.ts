import { ImageAtlas } from '#gpu-renderer/atlas/images'
import { IslandAtlas } from '#gpu-renderer/atlas/islands'
import { MaskAtlas } from '#gpu-renderer/atlas/masks'
import {
  totalBytes,
  type BackendPlan,
  type GpuBackend,
  type Pass,
  type PassItem
} from '#gpu-renderer/gpu/backend'
import {
  BUCKETS,
  INSTANCE_BYTES,
  INSTANCE_FLOATS,
  ISLAND_FLOATS,
  MASK_ENTRY_FLOATS,
  MB,
  POOL_PAGE_INSTANCES,
  TILE
} from '#gpu-renderer/layout'
import { editPage, refreezeChunks, type EditResult } from '#gpu-renderer/render/edits'
import { drawFrame } from '#gpu-renderer/render/frame'
import {
  buildPage,
  mirrorContext,
  type GpuSceneHost,
  type PageEntry
} from '#gpu-renderer/render/pages'
import { Pool } from '#gpu-renderer/render/pool'
import { TileCache } from '#gpu-renderer/render/tiles'
import type { Block } from '#gpu-renderer/scene/blocks'
import type { Box, Chunk, PageScene } from '#gpu-renderer/scene/page-scene'
import type { FieldChanges } from '#gpu-renderer/scene/patch'
import { GlyphKeys } from '#gpu-renderer/scene/text'
import { verifyScene, type Mismatch } from '#gpu-renderer/scene/verify'

import { drawNode } from '@onnich/core/canvas'

// The GPU scene renderer: a retained copy of each shown page in GPU buffers, drawn with one
// instanced draw per run of chunks, text as glyph masks, what it cannot draw yet as islands the
// canvas renderer draws into textures. Every GPU allocation is made up front from a fixed budget.
// Per frame, CPU work is proportional to the chunks in view, never to the page's layers.

export interface RendererOptions {
  budgetMB: number
  /** Above this many instances in view, the page is drawn from cached tiles. */
  liveMax: number
  /** A page child this heavy is drawn from cached tiles of its own while it is not edited. */
  freezeMin: number
  glyphMinPx: number
  motionGlyphMinPx: number
  textGamma: number
  /** CPU copies of glyph blocks, beyond which the least recently used are let go. */
  cpuFullMB: number
  textBudgetMs: number
  rasterBudgetMs: number
  islandBudgetMs: number
  /**
   * Budgets while a page just shown settles (until it is all drawn, for at most `settleMs`): the
   * user waits on the switch then, so frames do more of the work.
   */
  settleTextBudgetMs: number
  settleRasterBudgetMs: number
  settleIslandBudgetMs: number
  settleMs: number
  tileBudget: number
  tileInstanceBudget: number
  uploadBudgetMB: number
  /** Pages kept built for a warm switch back. */
  keepPages: number
}

export const DEFAULT_OPTIONS: RendererOptions = {
  budgetMB: 512,
  liveMax: 150_000,
  freezeMin: 300_000,
  glyphMinPx: 3,
  motionGlyphMinPx: 6,
  textGamma: 1.4,
  cpuFullMB: 192,
  textBudgetMs: 4,
  rasterBudgetMs: 2,
  islandBudgetMs: 3,
  settleTextBudgetMs: 12,
  settleRasterBudgetMs: 4,
  settleIslandBudgetMs: 8,
  settleMs: 3000,
  tileBudget: 6,
  tileInstanceBudget: 250_000,
  uploadBudgetMB: 96,
  keepPages: 12
}

export interface FrameView {
  zoom: number
  /** CSS pixels. */
  panX: number
  panY: number
  dpr: number
  /** Device pixels. */
  width: number
  height: number
  pageColor: readonly [number, number, number, number]
}

export interface FrameStats {
  cpuMs: number
  encodeMs: number
  visibleChunks: number
  liveCost: number
  tileMode: boolean
  tileRenders: number
  draws: number
  passes: number
  textLaidOut: number
  textMs: number
  buildsDeferred: number
  maskRasters: number
  rasterMissing: number
  islandRasters: number
  islandMs: number
  islandsMissing: number
  imagesWaiting: number
  uploadKB: number
  pending: boolean
}

export interface ShowResult {
  cold: boolean
  ms: number
  nodes: number
  islands: number
  reasons: Map<string, number>
}

/** Splits the budget into fixed allocations, so the GPU never holds more than it. */
export function planBudget(budgetMB: number, screenW: number, screenH: number): BackendPlan {
  const budget = budgetMB * MB
  const swap = screenW * screenH * 4 * 3
  const fixed = {
    masks: 8 * 2048 * 2048,
    thumbs: 2 * 2048 * 2048 * 4,
    full: 4 * 2048 * 2048 * 4,
    islands: 4 * 2048 * 2048 * 4,
    tables: 40 * MB,
    misc: 2 * MB
  }
  let rest = budget - swap - Object.values(fixed).reduce((a, b) => a + b, 0)
  const pageBytes = POOL_PAGE_INSTANCES * INSTANCE_BYTES
  const pool = Math.max(8 * pageBytes, Math.floor((rest * 0.55) / pageBytes) * pageBytes)
  rest -= pool
  return {
    poolBytes: pool,
    maskPages: 8,
    thumbPages: 2,
    fullPages: 4,
    islandPages: 4,
    cacheSlots: Math.max(16, Math.floor(rest / (TILE * TILE * 4)))
  }
}

export class GpuSceneRenderer {
  readonly opts: RendererOptions
  readonly keys = new GlyphKeys()
  readonly images: ImageAtlas
  readonly masks: MaskAtlas
  readonly islands: IslandAtlas
  readonly pool: Pool
  readonly tiles: TileCache
  readonly pages = new Map<string, PageEntry>()
  entry: PageEntry | null = null
  host: GpuSceneHost | null = null
  frameNo = 0
  frameUploads = 0
  textDeadline = 0
  textLaidOut = 0
  textMs = 0
  buildsDeferred = 0
  /** Until when the page shown last settles; 0 once it is all drawn. */
  settleUntil = 0
  lastScale = 0
  /** Advances as a frame does visible work, for progress reports. */
  progress = 0
  /** Edited chunks, drawn live and left out of cached tiles. */
  readonly thawed = new Set<Chunk>()
  readonly totals = { uploadedBytes: 0, blockEvictions: 0, fullDrops: 0, tileRenders: 0 }
  last: FrameStats | null = null
  private shows = 0
  /** Called when work finishing off the frame loop (an image decode) wants a frame. */
  onWork: (() => void) | null = null

  constructor(
    readonly backend: GpuBackend,
    readonly plan: BackendPlan,
    readonly canvas: HTMLCanvasElement,
    ck: GpuSceneHost['skia']['ck'],
    opts: Partial<RendererOptions> = {}
  ) {
    this.opts = { ...DEFAULT_OPTIONS, ...opts }
    this.pool = new Pool(Math.floor(plan.poolBytes / INSTANCE_BYTES / 64))
    this.masks = new MaskAtlas(this.keys, plan.maskPages)
    this.images = new ImageAtlas(plan.thumbPages, plan.fullPages)
    this.images.onDecoded = () => this.onWork?.()
    this.islands = new IslandAtlas(ck, plan.islandPages, (canvas, scene, island) => {
      const host = this.host
      if (!host) return
      const it = scene.islands[island]
      const node = host.graph.getNode(scene.nodes[it.node].id)
      if (node) drawNode(host.skia, canvas, host.graph, node, it.part)
    })
    this.tiles = new TileCache(backend.cacheSlots)
  }

  /** Whether the page shown last is still settling: frames then spend larger budgets. */
  settling(): boolean {
    return this.settleUntil > 0 && performance.now() < this.settleUntil
  }

  get scene(): PageScene | null {
    return this.entry?.scene ?? null
  }

  /** Shows a page, built from `host` unless a build of the same version is kept. */
  showPage(host: GpuSceneHost, pageId: string, version: string): ShowResult {
    const t0 = performance.now()
    this.host = host
    let entry = this.pages.get(pageId)
    if (entry && (entry.graph !== host.graph || entry.version !== version)) {
      this.dropEntry(pageId, entry)
      entry = undefined
    }
    const cold = !entry
    if (!entry) {
      entry = buildPage(host, pageId, version, this.keys, this.images)
      this.pages.set(pageId, entry)
    }
    entry.lastShown = ++this.shows
    if (this.entry !== entry) {
      this.bind(entry)
      this.settleUntil = t0 + this.opts.settleMs
    }
    this.trimPages()
    const scene = entry.scene
    return {
      cold,
      ms: performance.now() - t0,
      nodes: scene.nodes.length,
      islands: scene.islands.length,
      reasons: scene.islandReasons
    }
  }

  /**
   * Applies edits (each changed layer's changed fields) to the kept build of `pageId`, bringing
   * it to `version`: in place where its tables take them, else by building it again.
   */
  editPage(host: GpuSceneHost, pageId: string, version: string, changes: FieldChanges): EditResult {
    return editPage(this, host, pageId, version, changes)
  }

  /**
   * For development: the layers of the page shown whose build differs from the document, as
   * when a change came without an event (`verify.ts`). Empty when none, null with no page shown.
   */
  verifyShown(host: GpuSceneHost): Mismatch[] | null {
    const entry = this.entry
    if (!entry || entry.graph !== host.graph) return null
    return verifyScene(entry.scene, mirrorContext(host))
  }

  /** Whether the build kept of `pageId` holds layer `id`. */
  holdsOn(pageId: string, id: string): boolean {
    return this.pages.get(pageId)?.scene.indexOf(id) !== undefined
  }

  /** Whether a build of `pageId` at `version` is kept. */
  hasPage(pageId: string, version: string): boolean {
    return this.pages.get(pageId)?.version === version
  }

  /** Lets go of every kept build, as when the document is replaced. */
  dropPages(): void {
    for (const [id, entry] of this.pages) this.dropEntry(id, entry)
    this.entry = null
  }

  /** Makes `entry` the page drawn; its tables go to the GPU. */
  bind(entry: PageEntry) {
    this.entry = entry
    const scene = entry.scene
    const b = this.backend
    b.setTable('groups', scene.groups)
    b.setTable('clips', scene.clips)
    b.setTable('islands', scene.islandTable)
    scene.islandRowsDirty.clear()
    scene.islandTableGrew = false
    this.masks.growTable()
    b.setTable('masks', this.masks.table)
    this.masks.dirtyRows.clear()
    this.masks.tableGrew = false
    b.setTable('images', this.images.table)
    this.images.dirty = false
    this.thawed.clear()
  }

  /** Lets go of a kept build: its pool blocks, tiles and island rasters. */
  dropEntry(pageId: string, entry: PageEntry) {
    for (const ch of entry.scene.chunks) {
      for (const block of new Set([ch.lod, ch.full])) {
        if (block?.gpu) {
          this.pool.release(block.gpu)
          block.gpu = null
        }
      }
    }
    this.tiles.dropScope(entry.scope)
    this.islands.forget(entry.scene)
    this.pages.delete(pageId)
    if (this.entry === entry) this.entry = null
  }

  private trimPages() {
    if (this.pages.size <= this.opts.keepPages) return
    const old = [...this.pages]
      .filter(([, e]) => e !== this.entry)
      .sort((a, b) => a[1].lastShown - b[1].lastShown)
    for (const [id, entry] of old) {
      if (this.pages.size <= this.opts.keepPages) break
      this.dropEntry(id, entry)
    }
  }

  // ---- residency ----

  /** Puts a block in the pool, evicting the least recently used others as needed. */
  resident(block: Block): boolean {
    if (block.gpu) return true
    const bytes = block.count * INSTANCE_BYTES
    if (this.frameUploads > 0 && this.frameUploads + bytes > this.opts.uploadBudgetMB * MB)
      return false
    let allocation = this.pool.alloc(block.count)
    while (!allocation && this.evictOneBlock(block)) allocation = this.pool.alloc(block.count)
    if (!allocation) return false
    block.gpu = allocation
    this.backend.writePool(allocation.first, block.F.subarray(0, block.count * INSTANCE_FLOATS))
    this.frameUploads += bytes
    this.totals.uploadedBytes += bytes
    return true
  }

  private evictOneBlock(except: Block): boolean {
    let victim: Block | null = null
    for (const entry of this.pages.values()) {
      for (const ch of entry.scene.chunks) {
        for (const block of [ch.full, ch.lod]) {
          if (!block?.gpu || block === except || block.lastUsed === this.frameNo) continue
          if (!victim || block.lastUsed < victim.lastUsed) victim = block
        }
      }
    }
    if (!victim?.gpu) return false
    this.pool.release(victim.gpu)
    victim.gpu = null
    this.totals.blockEvictions++
    return true
  }

  /** The block a chunk draws at `scale`: greek bars while its text is too small, else glyphs. */
  blockFor(scene: PageScene, ch: Chunk, scale: number, min: number): Block {
    if (ch.maxEm * scale < min) return ch.lod
    if (ch.full) return ch.full
    const t0 = performance.now()
    if (t0 > this.textDeadline) {
      this.buildsDeferred++
      return ch.lod
    }
    const before = ch.texts.length
    const done = scene.layOutTexts(ch, this.textDeadline)
    this.textMs += performance.now() - t0
    if (!done) {
      this.buildsDeferred++
      return ch.lod
    }
    this.textLaidOut += before
    return scene.fullOf(ch) ?? ch.lod
  }

  costFor(ch: Chunk, scale: number, min: number): number {
    return ch.maxEm * scale >= min ? ch.fullCount : ch.lod.count
  }

  /** Keeps CPU copies of glyph blocks within `cpuFullMB`, least recently used out first. */
  private trimFull() {
    const cap = this.opts.cpuFullMB * MB
    let total = 0
    for (const entry of this.pages.values()) total += entry.scene.fullBytes
    if (total <= cap) return
    const old: Array<[PageScene, Chunk]> = []
    for (const entry of this.pages.values()) {
      for (const ch of entry.scene.chunks) {
        if (
          ch.full &&
          ch.full !== ch.lod &&
          ch.full.lastUsed !== this.frameNo &&
          !this.thawed.has(ch)
        )
          old.push([entry.scene, ch])
      }
    }
    old.sort((a, b) => (a[1].full?.lastUsed ?? 0) - (b[1].full?.lastUsed ?? 0))
    for (const [scene, ch] of old) {
      if (total <= cap) break
      if (ch.full?.gpu) this.pool.release(ch.full.gpu)
      total -= scene.dropFull(ch)
      this.totals.fullDrops++
    }
  }

  /** Marks cached tiles over `box` to be drawn again: what they show got sharper. */
  restale(box: Box): void {
    if (this.entry) this.tiles.markStale(this.entry.scope, box)
  }

  flushUploads(scene: PageScene): void {
    const b = this.backend
    for (const u of this.masks.uploads) b.uploadMask(u)
    this.masks.uploads = []
    if (this.masks.tableGrew) {
      b.setTable('masks', this.masks.table)
      this.masks.tableGrew = false
      this.masks.dirtyRows.clear()
    } else if (this.masks.dirtyRows.size > 0) {
      const row = BUCKETS * MASK_ENTRY_FLOATS
      writeRows(b, 'masks', this.masks.table, this.masks.dirtyRows, row)
      this.masks.dirtyRows.clear()
    }
    for (const u of this.images.uploads) b.uploadImage(u)
    this.images.uploads = []
    if (this.images.dirty) {
      b.setTable('images', this.images.table)
      this.images.dirty = false
    }
    for (const u of this.islands.uploads) b.uploadIsland(u)
    this.islands.uploads = []
    if (scene.islandTableGrew) {
      b.setTable('islands', scene.islandTable)
      scene.islandTableGrew = false
      scene.islandRowsDirty.clear()
    } else if (scene.islandRowsDirty.size > 0) {
      writeRows(b, 'islands', scene.islandTable, scene.islandRowsDirty, ISLAND_FLOATS)
      scene.islandRowsDirty.clear()
    }
  }

  frame(view: FrameView): FrameStats | null {
    const scene = this.scene
    if (!scene) return null
    if (this.canvas.width !== view.width) this.canvas.width = view.width
    if (this.canvas.height !== view.height) this.canvas.height = view.height
    this.backend.resize(view.width, view.height)
    refreezeChunks(this, performance.now())
    const stats = drawFrame(this, scene, view)
    this.trimFull()
    if (!stats.pending) this.settleUntil = 0
    this.last = stats
    return stats
  }

  submit(passes: Pass[], quads: number[]): number {
    return this.backend.submit(passes, new Float32Array(quads))
  }

  memory() {
    const b = this.backend.bytes
    let fullBytes = 0
    for (const entry of this.pages.values()) fullBytes += entry.scene.fullBytes
    return {
      backend: this.backend.name,
      budgetMB: this.opts.budgetMB,
      allocatedMB: Math.round(totalBytes(this.backend) / MB),
      byKind: Object.fromEntries(
        Object.entries(b).map(([k, v]) => [k, Math.round((v / MB) * 10) / 10])
      ),
      poolUsedMB: Math.round((this.pool.used * 64 * INSTANCE_BYTES) / MB),
      cpuGlyphBlocksMB: Math.round(fullBytes / MB),
      maskPages: this.masks.pages.length,
      islandPages: this.islands.pages.length,
      tiles: this.tiles.size,
      cacheSlots: this.tiles.slots,
      pagesKept: this.pages.size,
      glyphKeys: this.keys.list.length
    }
  }

  dispose(): void {
    this.dropPages()
    this.islands.dispose()
    this.images.dispose()
    this.backend.dispose()
  }
}

export type { PassItem }

function writeRows(
  backend: GpuBackend,
  name: 'masks' | 'islands',
  table: Float32Array,
  dirty: Set<number>,
  rowFloats: number
) {
  const rows = [...dirty].sort((a, b) => a - b)
  let start = rows[0]
  let end = rows[0]
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i] === end + 1) {
      end = rows[i]
      continue
    }
    backend.writeTable(name, table, start * rowFloats, (end + 1) * rowFloats)
    if (i < rows.length) start = end = rows[i]
  }
}
