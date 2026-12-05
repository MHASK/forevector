import { Flag, INSTANCE_FLOATS, Kind, packColor } from '#gpu-renderer/layout'
import { BlockWriter, type Block } from '#gpu-renderer/scene/blocks'
import type { PageScene } from '#gpu-renderer/scene/page-scene'
import { boxLines, textColor } from '#gpu-renderer/scene/text'

// A page's layers as instances, in painter order: a block a chunk and level of detail. Each block
// knows where each layer's instances start, so an edit writes only the layers it changed: in
// place when their counts stay, else spliced into a new block.

/** Where a layer's instances go: its group, clip and node, and its offset in the group. */
interface Placed {
  group: number
  clip: number
  node: number
  x: number
  y: number
}

/** Instances written in place in a block: [first, first + count). */
export interface Written {
  block: Block
  first: number
  count: number
}

/** Writes layers [from, to) as instances, glyphs only when `withGlyphs`. */
export function emitRange(scene: PageScene, from: number, to: number, withGlyphs: boolean): Block {
  const out = new BlockWriter()
  const starts = new Int32Array(to - from + 1)
  for (let i = from; i < to; i++) {
    starts[i - from] = out.count
    emitLayer(scene, out, i, withGlyphs)
  }
  starts[to - from] = out.count
  return out.seal(from, starts)
}

/**
 * Writes layers `dirty` (ascending, all in `block`'s range) again: in place when each keeps its
 * count of instances, else into a new block, the other layers' instances copied over.
 */
export function spliceBlock(
  scene: PageScene,
  block: Block,
  dirty: readonly number[],
  withGlyphs: boolean
): { block: Block; written: Written[] } {
  if (dirty.length === 0) return { block, written: [] }
  const fresh = new BlockWriter()
  const freshStarts: number[] = []
  let same = true
  for (const k of dirty) {
    freshStarts.push(fresh.count)
    emitLayer(scene, fresh, k, withGlyphs)
    const had = block.starts[k + 1 - block.from] - block.starts[k - block.from]
    if (fresh.count - freshStarts[freshStarts.length - 1] !== had) same = false
  }
  freshStarts.push(fresh.count)
  if (same) return { block, written: overwrite(block, dirty, fresh, freshStarts) }
  return { block: splice(block, dirty, fresh, freshStarts), written: [] }
}

/** Copies each dirty layer's new instances over its old ones; runs of neighbours merge. */
function overwrite(
  block: Block,
  dirty: readonly number[],
  fresh: BlockWriter,
  freshStarts: number[]
): Written[] {
  const F = fresh.floats
  const written: Written[] = []
  for (let j = 0; j < dirty.length; j++) {
    const first = block.starts[dirty[j] - block.from]
    const count = freshStarts[j + 1] - freshStarts[j]
    if (count === 0) continue
    block.F.set(
      F.subarray(freshStarts[j] * INSTANCE_FLOATS, freshStarts[j + 1] * INSTANCE_FLOATS),
      first * INSTANCE_FLOATS
    )
    const last = written.at(-1)
    if (last && last.first + last.count === first) last.count += count
    else written.push({ block, first, count })
  }
  return written
}

/** A new block: the old one's instances, each dirty layer's replaced by its new ones. */
function splice(
  block: Block,
  dirty: readonly number[],
  fresh: BlockWriter,
  freshStarts: number[]
): Block {
  const from = block.from
  const n = block.starts.length - 1
  const out = new BlockWriter()
  const starts = new Int32Array(n + 1)
  const F = fresh.floats
  let next = from
  const copyUpTo = (end: number) => {
    const base = block.starts[next - from]
    for (let i = next; i < end; i++) starts[i - from] = out.count + block.starts[i - from] - base
    out.copy(block.F, base, block.starts[end - from] - base)
    next = end
  }
  for (let j = 0; j < dirty.length; j++) {
    const k = dirty[j]
    copyUpTo(k)
    starts[k - from] = out.count
    out.copy(F, freshStarts[j], freshStarts[j + 1] - freshStarts[j])
    next = k + 1
  }
  copyUpTo(from + n)
  starts[n] = out.count
  return out.seal(from, starts)
}

function emitLayer(scene: PageScene, out: BlockWriter, i: number, withGlyphs: boolean) {
  const c = scene.nodes[i].c
  const island = scene.islandOf[i]
  // A text that became an island draws as greek bars until glyphs are wanted.
  if (island >= 0 && (c.shape !== 'text' || withGlyphs)) {
    putIsland(scene, out, island, i)
    return
  }
  const own = scene.groupOf[i]
  const at: Placed = {
    group: own >= 0 ? own : scene.parentGroup[i],
    clip: scene.clipOf[i],
    node: i,
    x: own >= 0 ? 0 : scene.localX[i],
    y: own >= 0 ? 0 : scene.localY[i]
  }
  if (c.shape === 'text') emitText(scene, out, i, at, withGlyphs)
  else emitShape(scene, out, i, at)
}

/** A text's greek bars, then its glyphs when `withGlyphs` and it is laid out. */
function emitText(scene: PageScene, out: BlockWriter, i: number, at: Placed, withGlyphs: boolean) {
  const node = scene.services.graph.getNode(scene.nodes[i].id)
  if (!node) return
  const { x, y, ...base } = at
  const run = scene.runs[i]
  const color = textColor(node, scene.services.space)
  for (const line of run ? run.lines : boxLines(node)) {
    out.put({
      ...base,
      kind: Kind.GREEK,
      x: x + line.x,
      y: y + line.y - line.size * 0.62,
      w: line.w,
      h: line.size * 0.55,
      fill: run?.colors[0] ?? color,
      extra: line.size
    })
  }
  if (!withGlyphs || !run) return
  const glyph = { ...base, kind: Kind.GLYPH, x: 0, y: 0, w: 0, h: 0, fill: 0, key: 0, extra: 0 }
  for (let j = 0; j < run.keys.length; j++) {
    const size = run.place[j * 3 + 2]
    glyph.x = x + run.place[j * 3]
    glyph.y = y + run.place[j * 3 + 1]
    glyph.w = size
    glyph.fill = run.colors[j]
    glyph.key = run.keys[j]
    glyph.extra = size
    out.put(glyph)
  }
}

/** A box or ellipse: one instance for a solid fill and stroke, else one a paint. */
function emitShape(scene: PageScene, out: BlockWriter, i: number, at: Placed) {
  const node = scene.nodes[i]
  const c = node.c
  const kind = c.shape === 'ellipse' ? Kind.ELLIPSE : Kind.RECT
  const shape = { ...at, w: node.w, h: node.h, radii: c.radii }
  const first = c.paints.at(0)
  const stroke = c.strokes.at(0)
  if (c.paints.length <= 1 && c.strokes.length <= 1 && first?.kind !== 'image') {
    if (!first && !stroke) return
    out.put({
      ...shape,
      kind,
      fill: first?.color ?? 0,
      stroke: stroke?.color ?? 0,
      weights: stroke?.weights,
      align: stroke?.align
    })
    return
  }
  for (const paint of c.paints) {
    if (paint.kind === 'solid') out.put({ ...shape, kind, fill: paint.color })
    else
      out.put({
        ...shape,
        kind: Kind.IMAGE,
        fill: packColor(1, 1, 1, paint.alpha),
        key: scene.services.imageId(paint.hash),
        flags: paint.fit ? Flag.FIT : 0
      })
  }
  for (const s of c.strokes) {
    out.put({ ...shape, kind, fill: 0, stroke: s.color, weights: s.weights, align: s.align })
  }
}

function putIsland(scene: PageScene, out: BlockWriter, island: number, node: number) {
  const it = scene.islands[island]
  const r = it.rect
  out.put({
    kind: Kind.ISLAND,
    x: r.minX,
    y: r.minY,
    w: r.maxX - r.minX,
    h: r.maxY - r.minY,
    fill: 0xffffffff,
    key: island,
    group: it.group,
    clip: scene.clipOf[node],
    node
  })
}
