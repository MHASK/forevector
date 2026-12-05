import { CLIP_FLOATS, GROUP_FLOATS, INSTANCE_FLOATS } from '#gpu-renderer/layout'
import {
  buildPage,
  mirrorContext,
  type GpuSceneHost,
  type PageEntry
} from '#gpu-renderer/render/pages'
import type { GpuSceneRenderer } from '#gpu-renderer/render/renderer'
import type { Box, Chunk, PageScene } from '#gpu-renderer/scene/page-scene'
import { patchScene, type FieldChanges, type PatchOutcome } from '#gpu-renderer/scene/patch'

// Edits to the page shown: applied to its kept build in place (`patch.ts`), or, when its tables
// cannot take them, by building the page again, keeping the laid-out texts and island rasters of
// the layers that did not change. A chunk an edit changed is drawn live, out of the cached
// tiles, until its edits pause.

export interface EditResult {
  /** 'patched' in place, 'rebuilt', or 'none' when no build of the page is kept. */
  done: 'patched' | 'rebuilt' | 'none'
  /** Why the page was built again. */
  reason: string | null
  ms: number
  /** Chunks written again or moved. */
  chunks: number
}

/** How long a chunk stays drawn live after its last edit. */
const THAW_MS = 400

/** Applies `changes` (each layer's changed fields) to the kept build of `pageId`. */
export function editPage(
  r: GpuSceneRenderer,
  host: GpuSceneHost,
  pageId: string,
  version: string,
  changes: FieldChanges
): EditResult {
  const t0 = performance.now()
  const entry = r.pages.get(pageId)
  if (!entry || entry.graph !== host.graph) return { done: 'none', reason: null, ms: 0, chunks: 0 }
  r.host = host
  const out = patchScene(entry.scene, changes, mirrorContext(host))
  if (out.rebuild === null) {
    applyPatch(r, entry, out)
    entry.version = version
    return {
      done: 'patched',
      reason: null,
      ms: performance.now() - t0,
      chunks: out.rewritten.size + out.moved.size
    }
  }
  rebuild(r, host, pageId, entry, version, new Set(changes.keys()))
  return { done: 'rebuilt', reason: out.rebuild, ms: performance.now() - t0, chunks: 0 }
}

function applyPatch(r: GpuSceneRenderer, entry: PageEntry, out: PatchOutcome) {
  const scene = entry.scene
  writeRowSet(r, 'groups', scene.groups, out.groupRows, GROUP_FLOATS)
  writeRowSet(r, 'clips', scene.clips, out.clipRows, CLIP_FLOATS)
  for (const island of out.staleIslands) r.islands.markStale(scene, island)
  const now = performance.now()
  for (const [ch, { before, layers }] of out.rewritten) {
    const { released, written } = scene.rewriteChunk(ch, layers)
    for (const block of released) {
      if (!block.gpu) continue
      r.pool.release(block.gpu)
      block.gpu = null
    }
    for (const w of written) {
      if (!w.block.gpu) continue
      const floats = w.block.F.subarray(
        w.first * INSTANCE_FLOATS,
        (w.first + w.count) * INSTANCE_FLOATS
      )
      r.backend.writePool(w.block.gpu.first + w.first, floats)
    }
    thaw(r, entry, ch, before, now)
  }
  for (const [ch, before] of out.moved) thaw(r, entry, ch, before, now)
}

function writeRowSet(
  r: GpuSceneRenderer,
  name: 'groups' | 'clips',
  table: Float32Array,
  rows: ReadonlySet<number>,
  rowFloats: number
) {
  const sorted = [...rows].sort((a, b) => a - b)
  let start = -1
  let end = -1
  for (const row of sorted) {
    if (row === end + 1) {
      end = row
      continue
    }
    if (start >= 0) r.backend.writeTable(name, table, start * rowFloats, (end + 1) * rowFloats)
    start = end = row
  }
  if (start >= 0) r.backend.writeTable(name, table, start * rowFloats, (end + 1) * rowFloats)
}

/** Draws a chunk live until its edits pause: the tiles that held it are drawn again without it. */
function thaw(r: GpuSceneRenderer, entry: PageEntry, ch: Chunk, before: Box, now: number) {
  ch.editedAt = now
  if (r.thawed.has(ch)) return
  r.thawed.add(ch)
  r.tiles.dropOver(entry.scope, before)
  r.tiles.dropOver(entry.scope, ch.bounds)
}

/** Takes chunks whose edits paused back into the cached tiles. */
export function refreezeChunks(r: GpuSceneRenderer, now: number): void {
  const entry = r.entry
  if (!entry || r.thawed.size === 0) return
  for (const ch of r.thawed) {
    if (now - ch.editedAt < THAW_MS) continue
    r.thawed.delete(ch)
    r.tiles.dropOver(entry.scope, ch.bounds)
  }
}

/** Builds the page again, keeping what the layers left unchanged had laid out and drawn. */
function rebuild(
  r: GpuSceneRenderer,
  host: GpuSceneHost,
  pageId: string,
  entry: PageEntry,
  version: string,
  changed: ReadonlySet<string>
) {
  const next = buildPage(host, pageId, version, r.keys, r.images, {
    scene: entry.scene,
    changed
  })
  adoptIslands(r, entry.scene, next.scene, changed)
  next.lastShown = entry.lastShown
  const shown = r.entry === entry
  r.dropEntry(pageId, entry)
  r.pages.set(pageId, next)
  if (shown) r.bind(next)
}

/**
 * Hands the island rasters of `prev` to `next` by layer. Those whose layer, or a layer they
 * draw, changed, or whose box changed size or turned, are drawn again, shown meanwhile.
 */
function adoptIslands(
  r: GpuSceneRenderer,
  prev: PageScene,
  next: PageScene,
  changed: ReadonlySet<string>
) {
  const pairs = new Map<number, number>()
  const stale = new Set<number>()
  for (let k = 0; k < next.islands.length; k++) {
    const it = next.islands[k]
    const i = prev.indexOf(next.nodes[it.node].id)
    const pk = i === undefined ? -1 : prev.islandOf[i]
    if (pk < 0 || prev.islands[pk].part !== it.part) continue
    pairs.set(pk, k)
    const a = prev.islands[pk]
    const sameSize =
      a.rect.maxX - a.rect.minX === it.rect.maxX - it.rect.minX &&
      a.rect.maxY - a.rect.minY === it.rect.maxY - it.rect.minY
    const t = a.toGroup
    const u = it.toGroup
    if (!sameSize || t[0] !== u[0] || t[1] !== u[1] || t[3] !== u[3] || t[4] !== u[4]) stale.add(k)
  }
  for (const id of changed) {
    const k = drawnBy(next, id)
    if (k >= 0) stale.add(k)
  }
  r.islands.adopt(prev, next, pairs)
  for (const k of stale) r.islands.markStale(next, k)
}

/** The island drawing layer `id`: its own, or a subtree island's around it; -1 for none. */
function drawnBy(scene: PageScene, id: string): number {
  const graph = scene.services.graph
  for (let at: string | null = id; at; at = graph.getNode(at)?.parentId ?? null) {
    const k = scene.indexOf(at)
    if (k === undefined) continue
    if (at === id && scene.islandOf[k] >= 0) return scene.islandOf[k]
    return scene.nodes[k].c.route === 'subtree' ? scene.islandOf[k] : -1
  }
  return -1
}
