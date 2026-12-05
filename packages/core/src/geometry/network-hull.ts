import type { VectorNetwork } from '@onnich/scene-graph'
import type { VisualBounds } from '@onnich/scene-graph/geometry'

/**
 * A box around a vector network's vertices and its segments' control points, which
 * holds every curve between them (a cubic stays inside its control points' hull).
 */
export function networkHull(network: VectorNetwork): VisualBounds | null {
  const { vertices, segments } = network
  if (vertices.length === 0) return null
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    box.minX = Math.min(box.minX, x)
    box.minY = Math.min(box.minY, y)
    box.maxX = Math.max(box.maxX, x)
    box.maxY = Math.max(box.maxY, y)
  }
  for (const v of vertices) add(v.x, v.y)
  for (const seg of segments) {
    const start = vertices.at(seg.start)
    const end = vertices.at(seg.end)
    if (start) add(start.x + seg.tangentStart.x, start.y + seg.tangentStart.y)
    if (end) add(end.x + seg.tangentEnd.x, end.y + seg.tangentEnd.y)
  }
  return Number.isFinite(box.minX) ? box : null
}
