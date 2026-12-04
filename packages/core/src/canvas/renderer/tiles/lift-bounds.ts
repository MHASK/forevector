import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

/** Forevector: the bounds arithmetic of layers lifted over the tiles (`./lifted`). */

export function union(a: VisualBounds, b: VisualBounds): VisualBounds {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY)
  }
}

export function intersection(a: VisualBounds, b: VisualBounds): VisualBounds | null {
  const minX = Math.max(a.minX, b.minX)
  const minY = Math.max(a.minY, b.minY)
  const maxX = Math.min(a.maxX, b.maxX)
  const maxY = Math.min(a.maxY, b.maxY)
  return minX < maxX && minY < maxY ? { minX, minY, maxX, maxY } : null
}

export function contains(outer: VisualBounds, inner: VisualBounds): boolean {
  return (
    inner.minX >= outer.minX &&
    inner.minY >= outer.minY &&
    inner.maxX <= outer.maxX &&
    inner.maxY <= outer.maxY
  )
}

export function moved(bounds: VisualBounds, dx: number, dy: number): VisualBounds {
  return {
    minX: bounds.minX + dx,
    minY: bounds.minY + dy,
    maxX: bounds.maxX + dx,
    maxY: bounds.maxY + dy
  }
}

export function expanded(bounds: VisualBounds, share: number): VisualBounds {
  const dx = (bounds.maxX - bounds.minX) * share
  const dy = (bounds.maxY - bounds.minY) * share
  return {
    minX: bounds.minX - dx,
    minY: bounds.minY - dy,
    maxX: bounds.maxX + dx,
    maxY: bounds.maxY + dy
  }
}

/** The box around `areas`, null for none. */
export function boundsOf(areas: readonly VisualBounds[]): VisualBounds | null {
  let bounds: VisualBounds | null = null
  for (const { minX, minY, maxX, maxY } of areas) {
    bounds = bounds ? union(bounds, { minX, minY, maxX, maxY }) : { minX, minY, maxX, maxY }
  }
  return bounds
}
