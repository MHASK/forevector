import { CLIP_FLOATS, GROUP_FLOATS } from '#gpu-renderer/layout'
import { classify, type Classified } from '#gpu-renderer/scene/classify'
import { drawnChildren, type MirrorContext } from '#gpu-renderer/scene/mirror'
import type { Box, Chunk, PageScene } from '#gpu-renderer/scene/page-scene'
import { largestFontSize } from '#gpu-renderer/scene/text'

import type { SceneNode } from '@onnich/scene-graph'
import { getNodeLocalMatrix } from '@onnich/scene-graph/coordinate'
import Matrix, { type Mat3 } from '@onnich/scene-graph/matrix'

// Edits applied to a built page in place, so a drag, a resize, a scrub or typing never builds the
// page again:
// - a layer moved or turned rewrites the group rows of its subtree, and the offsets of layers
//   drawn in their parent's group;
// - a layer's size, paints, strokes or corners write its chunk's instances again;
// - a text's content or style lays that text out again;
// - an island whose content changed is drawn again, its old raster standing in meanwhile; one
//   that only moved keeps its raster.
// A change the page's tables cannot take in place (a layer shown or hidden, drawn another way,
// gaining or losing a group of its own, or children added, removed or reordered) asks for a
// build instead.

/**
 * Each changed layer's changed fields. A layer whose children were added, removed, moved or
 * reordered has `childIds` among them; one added or moved to another parent, `parentId`.
 */
export type FieldChanges = ReadonlyMap<string, ReadonlySet<string>>

export interface PatchOutcome {
  /** Why the page must be built again instead; null when the edit was applied. */
  rebuild: string | null
  /** Chunks with layers to write again (ascending), and the chunks' bounds before. */
  rewritten: Map<Chunk, { before: Box; layers: number[] }>
  /** Chunks that moved without new instances, with their bounds before. */
  moved: Map<Chunk, Box>
  groupRows: Set<number>
  clipRows: Set<number>
  /** Islands whose content changed: drawn again, their old rasters shown meanwhile. */
  staleIslands: Set<number>
  /** Changed layers this page does not hold. */
  elsewhere: string[]
}

/** Fields that only move a layer in its parent. */
const MOVE_KEYS = new Set(['x', 'y'])
/** Fields that leave a text's laid-out glyphs as they are. */
const SAME_GLYPHS = new Set(['x', 'y', 'rotation', 'flipX', 'flipY', 'name', 'locked'])

function only(keys: ReadonlySet<string>, allowed: ReadonlySet<string>): boolean {
  for (const key of keys) if (!allowed.has(key)) return false
  return true
}

function sameMatrix(a: Mat3, b: Mat3): boolean {
  for (let i = 0; i < 9; i++) if (a[i] !== b[i]) return false
  return true
}

function sameLinear(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[3] === b[3] && a[4] === b[4]
}

const IDENTITY: Mat3 = Matrix.identity()

function samePaints(a: Classified, b: Classified): boolean {
  return (
    JSON.stringify([a.paints, a.strokes, a.radii]) ===
    JSON.stringify([b.paints, b.strokes, b.radii])
  )
}

type Where = 'elsewhere' | 'ignore' | 'rebuild' | number

/** Applies `changes` to `scene`, its layers as `ctx` gives them. */
export function patchScene(
  scene: PageScene,
  changes: FieldChanges,
  ctx: MirrorContext
): PatchOutcome {
  return new Patch(scene, ctx).apply(changes)
}

class Patch {
  private readonly graph
  private readonly out: PatchOutcome = {
    rebuild: null,
    rewritten: new Map(),
    moved: new Map(),
    groupRows: new Set(),
    clipRows: new Set(),
    staleIslands: new Set(),
    elsewhere: []
  }
  private readonly worldChanged: Uint8Array
  private readonly turned: Uint8Array
  /** Layers to write again, by chunk. */
  private readonly dirty = new Map<Chunk, Set<number>>()
  private readonly shifted = new Set<Chunk>()

  constructor(
    private readonly scene: PageScene,
    private readonly ctx: MirrorContext
  ) {
    this.graph = scene.services.graph
    this.worldChanged = new Uint8Array(scene.nodes.length)
    this.turned = new Uint8Array(scene.nodes.length)
  }

  apply(changes: FieldChanges): PatchOutcome {
    const own = new Map<number, ReadonlySet<string>>()
    for (const [id, keys] of changes) {
      if (id === this.scene.pageId) {
        if (keys.has('childIds')) return this.fail('children changed')
        continue
      }
      const i = this.scene.indexOf(id)
      if (i !== undefined) {
        const restructured = keys.has('childIds') || keys.has('parentId')
        if (restructured && this.scene.nodes[i].c.route !== 'subtree')
          return this.fail('children changed')
        own.set(i, keys)
        continue
      }
      const where = this.unmirrored(id)
      if (where === 'rebuild') return this.fail('a layer is shown')
      if (where === 'elsewhere') this.out.elsewhere.push(id)
      else if (where !== 'ignore') this.islandChanged(where)
    }
    const order = [...own.keys()].sort((a, b) => a - b)
    for (const i of order) this.moveSubtree(i)
    const touched = new Set(order)
    for (let i = 0; i < this.worldChanged.length; i++) if (this.worldChanged[i]) touched.add(i)
    for (const k of [...touched].sort((a, b) => a - b)) {
      const why = this.update(k, own.get(k))
      if (why) return this.fail(why)
    }
    this.finish()
    return this.out
  }

  private fail(why: string): PatchOutcome {
    this.out.rebuild = why
    return this.out
  }

  /**
   * Where a changed layer the scene does not hold is: inside a subtree island (its index), not
   * drawn under a drawn layer and still not drawn ('ignore'), drawn now ('rebuild'), or on
   * another page or none.
   */
  private unmirrored(id: string): Where {
    const graph = this.graph
    let child = graph.getNode(id)
    if (!child) return 'ignore'
    for (let at = child.parentId; at;) {
      if (at === this.scene.pageId) return this.drawsNow(child) ? 'rebuild' : 'ignore'
      const k = this.scene.indexOf(at)
      if (k !== undefined) {
        if (this.scene.nodes[k].c.route === 'subtree') return k
        return this.drawsNow(child) ? 'rebuild' : 'ignore'
      }
      const parent = graph.getNode(at)
      if (!parent) return 'ignore'
      child = parent
      at = parent.parentId
    }
    return 'elsewhere'
  }

  private drawsNow(node: SceneNode): boolean {
    if (this.ctx.blocked(node)) return false
    const children = drawnChildren(this.graph, node)
    return classify(this.graph, node, children, IDENTITY, this.ctx.space).route !== 'skip'
  }

  private islandChanged(k: number) {
    const island = this.scene.islandOf[k]
    if (island < 0) return
    this.out.staleIslands.add(island)
    this.refitIsland(k, island, true)
  }

  /** Recomputes world matrices from layer `i` down, where they changed. */
  private moveSubtree(i: number) {
    if (!this.recomputeWorld(i)) return
    const { nodes, end } = this.scene
    for (let k = i + 1; k < end[i]; k++) {
      if (this.worldChanged[nodes[k].parent]) this.recomputeWorld(k)
    }
  }

  private recomputeWorld(k: number): boolean {
    const m = this.scene.nodes[k]
    const node = this.graph.getNode(m.id)
    if (!node) return false
    const parentWorld = m.parent >= 0 ? this.scene.nodes[m.parent].world : IDENTITY
    const world = Matrix.multiply(parentWorld, getNodeLocalMatrix(this.ctx.project?.(node) ?? node))
    if (sameMatrix(world, m.world)) return false
    if (!sameLinear(world, m.world)) this.turned[k] = 1
    this.worldChanged[k] = 1
    m.world = world
    return true
  }

  /** Brings layer `k` up to date: its drawing, group row or offset, clip row and island. */
  private update(k: number, keys: ReadonlySet<string> | undefined): string | null {
    const scene = this.scene
    const m = scene.nodes[k]
    const ch = scene.chunkOfNode(k)
    if (keys || this.turned[k]) {
      const why = this.redraw(k, keys)
      if (why) return why
    }
    const g = scene.groupOf[k]
    const leaf = scene.end[k] === k + 1
    if (g >= 0) {
      if (leaf && m.c.shape !== 'text' && !this.ownsGroup(k)) return 'a layer turned back'
      if (this.worldChanged[k]) this.writeGroup(g, m.world)
    } else if (this.worldChanged[k]) {
      if (this.ownsGroup(k)) return 'a layer turned'
      const [x, y] = scene.localIn(scene.parentGroup[k], m.world[2], m.world[5])
      if (x !== scene.localX[k] || y !== scene.localY[k]) {
        scene.localX[k] = x
        scene.localY[k] = y
        this.markDirty(ch, k)
      }
    }
    if (this.worldChanged[k]) this.shifted.add(ch)
    const island = scene.islandOf[k]
    if (island >= 0 && (keys || this.worldChanged[k])) {
      if (keys && !only(keys, MOVE_KEYS)) this.out.staleIslands.add(island)
      this.refitIsland(k, island, keys !== undefined)
    }
    return null
  }

  /** Whether layer `k`, drawn natively, needs a group of its own: its linear part differs. */
  private ownsGroup(k: number): boolean {
    const scene = this.scene
    const m = scene.nodes[k]
    if (m.c.route !== 'native') return false
    if (m.c.shape === 'text') return true
    const around = scene.parentGroup[k]
    const owner = scene.groupNode[around]
    const aroundWorld = owner >= 0 ? scene.nodes[owner].world : IDENTITY
    return !sameLinear(m.world, aroundWorld)
  }

  /** Re-classifies layer `k`; a reason when that changes how it draws. */
  private redraw(k: number, keys: ReadonlySet<string> | undefined): string | null {
    const scene = this.scene
    const m = scene.nodes[k]
    const node = this.graph.getNode(m.id)
    if (!node) return 'a layer is gone'
    if (this.ctx.blocked(node)) return 'a layer waits for fonts'
    const children = drawnChildren(this.graph, node)
    const c = classify(this.graph, node, children, m.world, this.ctx.space, this.ctx.guides)
    if (c.route !== m.c.route || c.shape !== m.c.shape || c.clips !== m.c.clips)
      return c.route === 'skip' ? 'a layer is hidden' : 'a layer draws another way'
    const mirroredChildren = scene.end[k] > k + 1
    if (c.route !== 'subtree' && children !== mirroredChildren) return 'children changed'
    const ch = scene.chunkOfNode(k)
    const resized = m.w !== node.width || m.h !== node.height
    if (resized || !samePaints(c, m.c)) this.markDirty(ch, k)
    m.c = c
    m.w = node.width
    m.h = node.height
    if (c.shape === 'text' && keys && !only(keys, SAME_GLYPHS)) {
      m.fontSize = largestFontSize(node)
      if (scene.islandOf[k] < 0) scene.runs[k] = undefined
      this.markDirty(ch, k)
    }
    if (c.clips && scene.groupOf[k] >= 0 && mirroredChildren) this.writeClip(k)
    return null
  }

  private writeGroup(g: number, m: Mat3) {
    const G = this.scene.groups
    const o = g * GROUP_FLOATS
    G[o] = m[0]
    G[o + 1] = m[1]
    G[o + 2] = m[3]
    G[o + 3] = m[4]
    G[o + 4] = m[2]
    G[o + 5] = m[5]
    this.out.groupRows.add(g)
  }

  /** The clip row clipping layer `k` started, as its first child found it. */
  private writeClip(k: number) {
    const scene = this.scene
    const row = scene.clipOf[k + 1]
    if (row <= 0 || scene.nodes[k + 1].parent !== k) return
    const C = scene.clips
    const o = row * CLIP_FLOATS
    const m = scene.nodes[k]
    const [tl, tr, br, bl] = m.c.radii
    const values = [0, 0, m.w, m.h, scene.groupOf[k], scene.clipOf[k], 0, 0, tl, tr, br, bl]
    let same = true
    for (let j = 0; j < CLIP_FLOATS; j++) {
      if (C[o + j] !== Math.fround(values[j])) same = false
      C[o + j] = values[j]
    }
    if (!same) this.out.clipRows.add(row)
  }

  /**
   * Fits island `island` (layer `k`) to where it draws now. One that did not change itself, whose
   * parent sits in its group as before, is where it was.
   */
  private refitIsland(k: number, island: number, changed: boolean) {
    const scene = this.scene
    const it = scene.islands[island]
    if (!changed) {
      const m = scene.nodes[k]
      const parentWorld = m.parent >= 0 ? scene.nodes[m.parent].world : IDENTITY
      const inverse = Matrix.invert(scene.groupMatrix(it.group)) ?? IDENTITY
      if (sameMatrix(Matrix.multiply(inverse, parentWorld), it.toGroup)) return
    }
    const { rect, toGroup } = scene.islandGeometry(k, it.part, it.group)
    const r = it.rect
    const sameRect =
      rect.minX === r.minX && rect.minY === r.minY && rect.maxX === r.maxX && rect.maxY === r.maxY
    if (sameRect && sameMatrix(toGroup, it.toGroup)) return
    const sameSize =
      rect.maxX - rect.minX === r.maxX - r.minX && rect.maxY - rect.minY === r.maxY - r.minY
    if (!sameSize || !sameLinear(toGroup, it.toGroup)) this.out.staleIslands.add(island)
    it.rect = rect
    it.toGroup = toGroup
    scene.islandRowsDirty.add(island)
    const ch = scene.chunkOfNode(k)
    if (!sameRect) this.markDirty(ch, k)
    this.shifted.add(ch)
  }

  private markDirty(ch: Chunk, k: number) {
    let layers = this.dirty.get(ch)
    if (!layers) this.dirty.set(ch, (layers = new Set()))
    layers.add(k)
  }

  private finish() {
    const scene = this.scene
    for (const [ch, layers] of this.dirty) {
      this.out.rewritten.set(ch, {
        before: { ...ch.bounds },
        layers: [...layers].sort((a, b) => a - b)
      })
      this.shifted.delete(ch)
    }
    for (const ch of this.shifted) {
      this.out.moved.set(ch, { ...ch.bounds })
      scene.reboundChunk(ch)
    }
    if (this.out.groupRows.size > 0 || this.out.staleIslands.size > 0 || this.shifted.size > 0)
      scene.resetIslandBoxes()
  }
}
