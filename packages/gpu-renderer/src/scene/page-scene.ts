import { GROUP_FLOATS, ISLAND_FLOATS } from '#gpu-renderer/layout'
import type { Block } from '#gpu-renderer/scene/blocks'
import { emitRange, spliceBlock, type Written } from '#gpu-renderer/scene/emit'
import type { MirroredPage, MirrorNode } from '#gpu-renderer/scene/mirror'
import {
  buildClips,
  buildGroups,
  firstGroups,
  largest,
  subtreeEnds
} from '#gpu-renderer/scene/tables'
import type { GlyphRun } from '#gpu-renderer/scene/text'

import type { ColorProfile, SceneGraph, SceneNode } from '@onnich/scene-graph'
import Matrix, { type Mat3 } from '@onnich/scene-graph/matrix'
import type { Rect, Vector } from '@onnich/scene-graph/primitives'

// A page as the GPU draws it.
//
// - Groups: a layer with children, a turned layer, and a text each own a group, a 2×3 world
//   matrix in one page-wide table. Groups are numbered depth first, so a subtree's groups are one
//   contiguous range: moving a frame rewrites that range and nothing else.
// - Instances: 64-byte records in their group's space, in painter order, one block per chunk
//   (a page child's subtree) and level of detail.
// - Clips: a clipping layer's box and corner radii in its own group, and the clip around it.
// - Islands: layers drawn by the canvas renderer into textures; each has a row of its own.

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface Island {
  node: number
  part: 'own' | 'subtree'
  group: number
  /** Its box in its group's space. */
  rect: Box
  /** From the space its parent draws in to its group's. */
  toGroup: Mat3
}

export interface Chunk {
  node: number
  end: number
  bounds: Box
  /** Text as greek bars, eagerly. */
  lod: Block
  /** With glyphs, once its texts are laid out. */
  full: Block | null
  fullCount: number
  /** Its largest font size in world units. */
  maxEm: number
  texts: number[]
  islands: number[]
  /** Images it draws, each with its largest side in world units. */
  images: Map<number, number>
  /** Glyph keys its texts use, each with its largest size in world units. */
  keysUsed: Map<number, number>
  lastUsed: number
  masksOkAt: number
  masksOkEvictions: number
  frozenOffset: Vector | null
  /** When an edit last changed it; 0 for never. */
  editedAt: number
}

export interface SceneServices {
  graph: SceneGraph
  space: ColorProfile
  imageId(hash: string): number
  /** Where a layer and its children draw, in its parent's space. */
  drawnRect(node: SceneNode): Rect
  /** Where a layer draws what it paints itself, effects included, in its own axes. */
  ownRect(node: SceneNode): Rect
  glyphRun(node: SceneNode): GlyphRun | null
}

const IDENTITY: Mat3 = Matrix.identity()

export function emptyBox(): Box {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
}

export function grow(box: Box, m: Mat3, x0: number, y0: number, x1: number, y1: number) {
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1]
  ]) {
    const wx = m[0] * x + m[1] * y + m[2]
    const wy = m[3] * x + m[4] * y + m[5]
    if (wx < box.minX) box.minX = wx
    if (wy < box.minY) box.minY = wy
    if (wx > box.maxX) box.maxX = wx
    if (wy > box.maxY) box.maxY = wy
  }
}

function invert(m: Mat3): Mat3 {
  return Matrix.invert(m) ?? IDENTITY
}

export class PageScene {
  readonly pageId: string
  readonly nodes: MirrorNode[]
  readonly groupOf: Int32Array
  readonly parentGroup: Int32Array
  readonly localX: Float32Array
  readonly localY: Float32Array
  readonly end: Int32Array
  readonly clipOf: Int32Array
  readonly islandOf: Int32Array
  readonly firstGroupAtOrAfter: Int32Array
  readonly groupNode: number[]
  groups: Float32Array
  clips: Float32Array
  islandTable = new Float32Array(16 * ISLAND_FLOATS)
  /** Set when the island table grew, so its whole upload is due. */
  islandTableGrew = false
  /** Island rows changed since the last upload. */
  readonly islandRowsDirty = new Set<number>()
  /** The raster level each island was last wanted at. */
  readonly islandWanted: number[] = []
  readonly islands: Island[] = []
  readonly chunks: Chunk[] = []
  readonly runs: Array<GlyphRun | null | undefined>
  readonly ms: { mirror: number; build: number; instances: number }
  instanceCount = 0
  fullBytes = 0
  fullBuilds = 0
  islandReasons: Map<string, number>
  private index: Map<string, number> | null = null

  constructor(
    page: MirroredPage,
    readonly services: SceneServices,
    /** A build of the same page this one follows, and the layers changed since it was made. */
    previous?: { scene: PageScene; changed: ReadonlySet<string> }
  ) {
    const t0 = performance.now()
    this.pageId = page.pageId
    this.islandReasons = page.reasons
    const nodes = page.nodes
    this.nodes = nodes
    const n = nodes.length
    this.runs = Array.from({ length: n })
    const { groupOf, parentGroup, groups, groupNode } = buildGroups(nodes)
    this.groupOf = groupOf
    this.parentGroup = parentGroup
    this.groupNode = groupNode
    this.groups = new Float32Array(groups)

    // Offsets of group-less layers in their parent's group.
    this.localX = new Float32Array(n)
    this.localY = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      if (groupOf[i] >= 0) continue
      const [x, y] = this.localIn(parentGroup[i], nodes[i].world[2], nodes[i].world[5])
      this.localX[i] = x
      this.localY[i] = y
    }
    this.end = subtreeEnds(nodes)
    this.firstGroupAtOrAfter = firstGroups(groupOf, groupNode.length)
    const { clipOf, clips } = buildClips(nodes, groupOf)
    this.clipOf = clipOf
    this.clips = clips

    if (previous) this.carryRuns(previous.scene, previous.changed)
    this.islandOf = new Int32Array(n).fill(-1)
    for (let i = 0; i < n; i++) {
      if (nodes[i].c.route === 'own' || nodes[i].c.route === 'subtree') this.addIsland(i)
    }
    this.ms = { mirror: page.ms, build: performance.now() - t0, instances: 0 }

    // Chunks: page children.
    const t1 = performance.now()
    for (let i = 0; i < n; i++) if (nodes[i].parent === -1) this.chunks.push(this.buildChunk(i))
    this.ms.instances = performance.now() - t1
  }

  /** Where layer `id` is in `nodes`, if the scene holds it. */
  indexOf(id: string): number | undefined {
    if (!this.index) {
      this.index = new Map()
      for (let i = 0; i < this.nodes.length; i++) this.index.set(this.nodes[i].id, i)
    }
    return this.index.get(id)
  }

  /** Takes the laid-out texts of `previous` whose layers did not change. */
  private carryRuns(previous: PageScene, changed: ReadonlySet<string>) {
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i]
      if (node.c.shape !== 'text' || changed.has(node.id)) continue
      const k = previous.indexOf(node.id)
      if (k === undefined) continue
      const run = previous.runs[k]
      if (run && previous.nodes[k].c.shape === 'text') this.runs[i] = run
    }
  }

  /** A world point in group `g`'s space. */
  localIn(g: number, wx: number, wy: number): [number, number] {
    const G = this.groups
    const o = g * GROUP_FLOATS
    const a = G[o]
    const b = G[o + 1]
    const c = G[o + 2]
    const d = G[o + 3]
    const det = a * d - b * c || 1
    const x = wx - G[o + 4]
    const y = wy - G[o + 5]
    return [(d * x - b * y) / det, (-c * x + a * y) / det]
  }

  /** Group `g`'s world matrix. */
  groupMatrix(g: number): Mat3 {
    const G = this.groups
    const o = g * GROUP_FLOATS
    return [G[o], G[o + 1], G[o + 4], G[o + 2], G[o + 3], G[o + 5], 0, 0, 1]
  }

  /** Where island layer `i` draws in its group, and the matrix from its parent's space there. */
  islandGeometry(i: number, part: Island['part'], group: number): Pick<Island, 'rect' | 'toGroup'> {
    const node = this.nodes[i]
    const scene = this.services.graph.getNode(node.id)
    const parentWorld = node.parent >= 0 ? this.nodes[node.parent].world : IDENTITY
    const toGroup = Matrix.multiply(invert(this.groupMatrix(group)), parentWorld)
    const rect = emptyBox()
    if (scene) {
      if (part === 'subtree') {
        const r = this.services.drawnRect(scene)
        grow(rect, toGroup, r.x, r.y, r.x + r.width, r.y + r.height)
      } else {
        const out =
          largest(
            scene.strokes.map((s) => s.weight),
            0
          ) + 1
        const local = Matrix.multiply(toGroup, invert(parentWorld), node.world)
        grow(rect, local, -out, -out, node.w + out, node.h + out)
        const own = this.services.ownRect(scene)
        grow(rect, local, own.x, own.y, own.x + own.width, own.y + own.height)
      }
    }
    if (!Number.isFinite(rect.minX)) Object.assign(rect, { minX: 0, minY: 0, maxX: 0, maxY: 0 })
    return { rect, toGroup }
  }

  /** Makes node `i` an island, drawn with its children, or what it paints itself for `own`. */
  addIsland(i: number): number {
    const part = this.nodes[i].c.route === 'own' ? 'own' : 'subtree'
    const group = this.groupOf[i] >= 0 && part === 'own' ? this.groupOf[i] : this.parentGroup[i]
    const { rect, toGroup } = this.islandGeometry(i, part, group)
    const index = this.islands.length
    this.islands.push({ node: i, part, group, rect, toGroup })
    this.islandOf[i] = index
    if (this.islandTable.length < (index + 1) * ISLAND_FLOATS) {
      const table = new Float32Array((index + 1) * 2 * ISLAND_FLOATS)
      table.set(this.islandTable)
      this.islandTable = table
      this.islandTableGrew = true
    }
    return index
  }

  private buildChunk(i: number): Chunk {
    const info = this.chunkInfo(i)
    const chunk: Chunk = {
      node: i,
      end: this.end[i],
      ...info,
      lod: emitRange(this, i, this.end[i], false),
      full: null,
      fullCount: 0,
      keysUsed: new Map(),
      lastUsed: 0,
      masksOkAt: -1,
      masksOkEvictions: -1,
      frozenOffset: null,
      editedAt: 0
    }
    chunk.fullCount = chunk.lod.count + info.glyphEstimate
    if (info.texts.length === 0) chunk.full = chunk.lod
    this.instanceCount += chunk.fullCount
    return chunk
  }

  /**
   * Writes a chunk again after an edit: its bounds, texts, islands and images, and the
   * instances of its layers `dirty` (ascending) in its blocks, in place where their counts stay,
   * else into new blocks. A glyph block waiting for a text laid out again is dropped. What it
   * wrote in place is returned for the caller to upload, and the blocks it replaced to release.
   */
  rewriteChunk(ch: Chunk, dirty: readonly number[]): { released: Block[]; written: Written[] } {
    const released: Block[] = []
    const written: Written[] = []
    const info = this.chunkInfo(ch.node)
    this.instanceCount -= ch.fullCount
    Object.assign(ch, info)
    const hadFull = ch.full !== null && ch.full !== ch.lod
    const lod = spliceBlock(this, ch.lod, dirty, false)
    if (lod.block !== ch.lod) released.push(ch.lod)
    for (const w of lod.written) written.push(w)
    const relaid = dirty.some((k) => this.nodes[k].c.shape === 'text' && this.runs[k] === undefined)
    if (info.texts.length === 0) {
      if (ch.full && hadFull) {
        released.push(ch.full)
        this.fullBytes -= ch.full.F.byteLength
      }
      ch.full = lod.block
    } else if (ch.full && hadFull && !relaid) {
      const full = spliceBlock(this, ch.full, dirty, true)
      if (full.block !== ch.full) {
        released.push(ch.full)
        this.fullBytes += full.block.F.byteLength - ch.full.F.byteLength
      }
      for (const w of full.written) written.push(w)
      ch.full = full.block
    } else {
      if (ch.full && hadFull) {
        released.push(ch.full)
        this.fullBytes -= ch.full.F.byteLength
      }
      ch.full = null
    }
    ch.lod = lod.block
    ch.fullCount = ch.full ? ch.full.count : ch.lod.count + info.glyphEstimate
    if (relaid) {
      ch.keysUsed = new Map()
      ch.masksOkAt = -1
    }
    this.instanceCount += ch.fullCount
    if (!ch.full && info.texts.every((k) => this.runs[k] !== undefined)) {
      for (const k of info.texts) this.noteKeys(ch, k)
      this.fullOf(ch)
    }
    return { released, written }
  }

  /** Brings a chunk's bounds up to date after its layers moved. */
  reboundChunk(ch: Chunk): void {
    ch.bounds = this.chunkInfo(ch.node).bounds
  }

  private chunkInfo(i: number) {
    const nodes = this.nodes
    const bounds = emptyBox()
    const texts: number[] = []
    const islands: number[] = []
    const images = new Map<number, number>()
    let maxEm = 0
    let glyphEstimate = 0
    for (let k = i; k < this.end[i]; k++) {
      const node = nodes[k]
      const c = node.c
      const island = this.islandOf[k]
      if (island >= 0) {
        const it = this.islands[island]
        const r = it.rect
        grow(bounds, this.groupMatrix(it.group), r.minX, r.minY, r.maxX, r.maxY)
        islands.push(island)
      } else {
        const out =
          largest(
            c.strokes.map((s) => largest(s.weights, 0)),
            0
          ) + node.fontSize
        grow(bounds, node.world, -out, -out, node.w + out, node.h + out)
      }
      for (const paint of c.paints) {
        if (paint.kind !== 'image') continue
        const id = this.services.imageId(paint.hash)
        const m = node.world
        const side = Math.max(node.w, node.h) * Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]))
        images.set(id, Math.max(images.get(id) ?? 0, side))
      }
      if (c.route === 'native' && c.shape === 'text') {
        texts.push(k)
        const scale = Math.sqrt(
          Math.abs(node.world[0] * node.world[4] - node.world[1] * node.world[3])
        )
        maxEm = Math.max(maxEm, node.fontSize * scale)
        glyphEstimate += this.services.graph.getNode(node.id)?.text.length ?? 0
      }
    }
    if (!Number.isFinite(bounds.minX)) Object.assign(bounds, { minX: 0, minY: 0, maxX: 0, maxY: 0 })
    return { bounds, maxEm, texts, islands, images, glyphEstimate }
  }

  /**
   * Lays out a chunk's texts until `deadline`; true once all are. A text whose glyphs cannot all
   * be drawn natively becomes an island.
   */
  layOutTexts(ch: Chunk, deadline: number): boolean {
    const graph = this.services.graph
    for (const k of ch.texts) {
      if (this.runs[k] !== undefined) continue
      if (performance.now() > deadline) return false
      const scene = graph.getNode(this.nodes[k].id)
      const run = scene ? this.services.glyphRun(scene) : null
      this.runs[k] = run
      if (!run) {
        if (this.islandOf[k] < 0) ch.islands.push(this.addIsland(k))
        continue
      }
      this.noteKeys(ch, k)
    }
    return true
  }

  /** Records the glyph keys text `k` uses in its chunk, each at its largest size drawn. */
  private noteKeys(ch: Chunk, k: number) {
    const run = this.runs[k]
    if (!run) return
    const m = this.nodes[k].world
    const scale = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]))
    for (let j = 0; j < run.keys.length; j++) {
      const key = run.keys[j]
      const em = run.place[j * 3 + 2] * scale
      if (em > (ch.keysUsed.get(key) ?? 0)) ch.keysUsed.set(key, em)
    }
  }

  /** The chunk's block with glyphs, once its texts are laid out. */
  fullOf(ch: Chunk): Block | null {
    if (ch.full) return ch.full
    if (ch.texts.some((k) => this.runs[k] === undefined)) return null
    ch.full = emitRange(this, ch.node, ch.end, true)
    this.instanceCount += ch.full.count - ch.fullCount
    ch.fullCount = ch.full.count
    this.fullBytes += ch.full.F.byteLength
    this.fullBuilds++
    return ch.full
  }

  /** Drops a chunk's full block (its CPU copy); the caller releases its GPU allocation first. */
  dropFull(ch: Chunk): number {
    if (!ch.full || ch.full === ch.lod) return 0
    const bytes = ch.full.F.byteLength
    ch.full = null
    this.fullBytes -= bytes
    return bytes
  }

  private islandBoxes = new Float32Array(0)

  /** Forgets the islands' world boxes, as when groups or island boxes moved. */
  resetIslandBoxes(): void {
    this.islandBoxes.fill(Number.NaN)
  }

  /** Island `k`'s box in world units, and the scale of its group. */
  islandWorld(k: number): { box: Box; scale: number } {
    if (this.islandBoxes.length < this.islands.length * 5) {
      const boxes = new Float32Array(this.islands.length * 2 * 5).fill(Number.NaN)
      boxes.set(this.islandBoxes)
      this.islandBoxes = boxes
    }
    const B = this.islandBoxes
    const o = k * 5
    if (Number.isNaN(B[o])) {
      const it = this.islands[k]
      const m = this.groupMatrix(it.group)
      const box = emptyBox()
      grow(box, m, it.rect.minX, it.rect.minY, it.rect.maxX, it.rect.maxY)
      B[o] = box.minX
      B[o + 1] = box.minY
      B[o + 2] = box.maxX
      B[o + 3] = box.maxY
      B[o + 4] = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]))
    }
    return {
      box: { minX: B[o], minY: B[o + 1], maxX: B[o + 2], maxY: B[o + 3] },
      scale: B[o + 4]
    }
  }

  /** Groups of node i's subtree: [g0, g1). */
  subtreeGroups(i: number): [number, number] {
    return [this.firstGroupAtOrAfter[i], this.firstGroupAtOrAfter[this.end[i]]]
  }

  /** The chunk node `i` is in. */
  chunkOfNode(i: number): Chunk {
    const cs = this.chunks
    let lo = 0
    let hi = cs.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (cs[mid].node <= i) lo = mid
      else hi = mid - 1
    }
    return cs[lo]
  }
}
