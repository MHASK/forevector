import type { Vector } from '@onnich/scene-graph/primitives'

/** Shelf packing in a square page: rows of the tallest item on them, filled left to right. */
export class Shelves {
  private y = 0
  private shelves: Array<{ y: number; h: number; x: number }> = []

  constructor(private readonly size: number) {}

  reset(): void {
    this.y = 0
    this.shelves = []
  }

  alloc(w: number, h: number): Vector | null {
    for (const shelf of this.shelves) {
      if (h <= shelf.h && shelf.x + w <= this.size) {
        const at = { x: shelf.x, y: shelf.y }
        shelf.x += w
        return at
      }
    }
    if (this.y + h > this.size || w > this.size) return null
    const shelf = { y: this.y, h, x: w }
    this.shelves.push(shelf)
    this.y += h
    return { x: 0, y: shelf.y }
  }
}

/** A page of an atlas: its packing, when it was last drawn from, and what it holds. */
export interface AtlasPage<T> {
  shelves: Shelves
  lastUsed: number
  holds: Set<T>
}

/** The least recently used of `pages`, by index. */
export function leastRecentlyUsed<T>(pages: ReadonlyArray<AtlasPage<T>>): number {
  let victim = 0
  for (let p = 1; p < pages.length; p++) if (pages[p].lastUsed < pages[victim].lastUsed) victim = p
  return victim
}
