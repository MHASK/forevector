import { bucketOf } from '#gpu-renderer/layout'
import type { GpuSceneRenderer } from '#gpu-renderer/render/renderer'
import type { Box, Chunk, PageScene } from '#gpu-renderer/scene/page-scene'

// The raster work a frame does within its budgets: glyph masks, islands and images for the
// chunks in view, those with nothing to show yet first.

/** Glyph masks for the visible chunks' text at the sizes drawn. */
export function maskWork(
  r: GpuSceneRenderer,
  visible: Chunk[],
  scale: number
): { rasterized: number; missing: number } {
  const o = r.opts
  const deadline = performance.now() + (r.settling() ? o.settleRasterBudgetMs : o.rasterBudgetMs)
  const before = r.masks.stats.rasterized
  let missing = 0
  const evictions = r.masks.stats.evictions
  const sizeKey = bucketOf(scale * 16)
  for (const ch of visible) {
    if (!ch.full || ch.full === ch.lod) continue
    if (ch.masksOkAt === sizeKey && ch.masksOkEvictions === evictions) {
      for (const key of ch.keysUsed.keys()) r.masks.touch(key)
      continue
    }
    let ok = true
    for (const [key, em] of ch.keysUsed) {
      const px = em * scale
      if (px < r.opts.glyphMinPx) continue
      const bucket = bucketOf(px)
      if (r.masks.use(key, bucket)) continue
      if (performance.now() > deadline && (r.masks.byKey.get(key)?.size ?? 0) > 0) {
        missing++
        ok = false
        continue
      }
      r.masks.ensure(key, bucket)
    }
    if (ok) {
      if (ch.masksOkAt >= 0 && ch.masksOkAt !== sizeKey) r.restale(ch.bounds)
      ch.masksOkAt = sizeKey
      ch.masksOkEvictions = evictions
    }
  }
  return { rasterized: r.masks.stats.rasterized - before, missing }
}

/** Islands in view at the scale drawn; those with nothing drawn yet first. */
export function islandWork(
  r: GpuSceneRenderer,
  scene: PageScene,
  visible: Chunk[],
  world: Box,
  scale: number,
  zooming: boolean
) {
  const t0 = performance.now()
  const o = r.opts
  const deadline = t0 + (r.settling() ? o.settleIslandBudgetMs : o.islandBudgetMs)
  const wanted: Array<[island: number, level: number, first: boolean]> = []
  let deferred = 0
  for (const ch of visible) {
    for (const k of ch.islands) {
      const { box, scale: groupScale } = scene.islandWorld(k)
      if (
        box.maxX < world.minX ||
        box.minX > world.maxX ||
        box.maxY < world.minY ||
        box.minY > world.maxY
      )
        continue
      const level = Math.ceil(Math.log2(Math.max(scale * groupScale, 1 / 256)) * 2 - 1e-6)
      scene.islandWanted[k] = level
      if (r.islands.has(scene, k, level)) {
        r.islands.show(scene, k, level)
        continue
      }
      const first = !r.islands.hasAny(scene, k)
      // While the zoom moves, an island keeps the nearest level it has, until the zoom rests.
      if (zooming && !first) {
        r.islands.show(scene, k, level)
        deferred++
        continue
      }
      wanted.push([k, level, first])
    }
  }
  wanted.sort((a, b) => Number(b[2]) - Number(a[2]))
  let rasterized = 0
  let missing = 0
  const host = r.host
  for (const [k, level] of wanted) {
    if (rasterized > 0 && performance.now() > deadline) {
      missing++
      r.islands.show(scene, k, level)
      continue
    }
    const drawn = host ? r.islands.rasterize(scene, k, level) : 'failed'
    if (drawn === 'drawn') {
      rasterized++
      r.restale(scene.islandWorld(k).box)
    }
    r.islands.show(scene, k, level)
  }
  return { rasterized, missing: missing + deferred, ms: performance.now() - t0 }
}

/** Decodes the visible chunks' images, and fetches the full size of those drawn large. */
export function imageWork(r: GpuSceneRenderer, visible: Chunk[], scale: number): number {
  const graph = r.host?.graph
  if (!graph) return 0
  let waiting = 0
  for (const ch of visible) {
    for (const [id, side] of ch.images) {
      if (r.images.waiting(id)) {
        const bytes = graph.images.get(r.images.hashOf(id))
        if (bytes) {
          r.images.decode(id, bytes)
          waiting++
        }
        continue
      }
      if (side * scale > 160) r.images.wantFull(id)
    }
  }
  return waiting
}
