import { TILE } from '#gpu-renderer/layout'
import type { Box } from '#gpu-renderer/scene/page-scene'

// Cached tiles: 512² layers of one texture array, shared by a page's tile pyramid (whole pages
// drawn too heavy to draw live) and frozen frames (one heavy page child, cached as it is not
// being edited). Least recently used out first; a tile drawn from this frame is never evicted.

export interface Tile {
  key: string
  slot: number
  level: number
  scope: string
  tx: number
  ty: number
  size: number
  stale: boolean
  lastUsed: number
}

export interface TileKey {
  key: string
  tx: number
  ty: number
  level: number
  size: number
}

export class TileCache {
  readonly tiles = new Map<string, Tile>()
  private readonly free: number[] = []
  frame = 0
  evictions = 0

  constructor(readonly slots: number) {
    for (let i = slots - 1; i >= 0; i--) this.free.push(i)
  }

  alloc(): number {
    const slot = this.free.pop()
    if (slot !== undefined) return slot
    let victim: Tile | null = null
    for (const tile of this.tiles.values()) {
      if (tile.lastUsed === this.frame) continue
      if (!victim || tile.lastUsed < victim.lastUsed) victim = tile
    }
    if (!victim) return -1
    this.tiles.delete(victim.key)
    this.evictions++
    return victim.slot
  }

  release(slot: number): void {
    this.free.push(slot)
  }

  drop(tile: Tile): void {
    if (this.tiles.get(tile.key) !== tile) return
    this.tiles.delete(tile.key)
    this.free.push(tile.slot)
  }

  /** Drops every tile of scopes starting with `prefix`. */
  dropScope(prefix: string): void {
    for (const tile of this.tiles.values()) if (tile.scope.startsWith(prefix)) this.drop(tile)
  }

  keys(scope: string, level: number, r: Box): TileKey[] {
    const size = TILE / level
    const out: TileKey[] = []
    const x0 = Math.floor(r.minX / size)
    const y0 = Math.floor(r.minY / size)
    for (let ty = y0; ty * size < r.maxY; ty++) {
      for (let tx = x0; tx * size < r.maxX; tx++) {
        out.push({ key: `${scope}|${level}|${tx}|${ty}`, tx, ty, level, size })
      }
    }
    return out
  }

  /** Marks tiles of `scope` (and frozen frames under it) over `box` stale, to be drawn again. */
  markStale(scopePrefix: string, box: Box): void {
    for (const tile of this.tiles.values()) {
      if (!tile.scope.startsWith(scopePrefix)) continue
      const s = tile.size
      if (
        tile.tx * s < box.maxX &&
        (tile.tx + 1) * s > box.minX &&
        tile.ty * s < box.maxY &&
        (tile.ty + 1) * s > box.minY
      )
        tile.stale = true
    }
  }

  /** Drops tiles of `scope` (and frozen frames under it) over `box`, to be drawn again. */
  dropOver(scopePrefix: string, box: Box): void {
    for (const tile of this.tiles.values()) {
      if (!tile.scope.startsWith(scopePrefix)) continue
      const s = tile.size
      if (
        tile.tx * s < box.maxX &&
        (tile.tx + 1) * s > box.minX &&
        tile.ty * s < box.maxY &&
        (tile.ty + 1) * s > box.minY
      )
        this.drop(tile)
    }
  }

  clear(): void {
    for (const tile of this.tiles.values()) this.drop(tile)
  }

  get size(): number {
    return this.tiles.size
  }
}

export function tileRect(t: { tx: number; ty: number; size: number }, off = { x: 0, y: 0 }): Box {
  return {
    minX: t.tx * t.size + off.x,
    minY: t.ty * t.size + off.y,
    maxX: (t.tx + 1) * t.size + off.x,
    maxY: (t.ty + 1) * t.size + off.y
  }
}
