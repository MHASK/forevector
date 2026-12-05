import { describe, expect, test } from 'bun:test'

import { Shelves } from '#gpu-renderer/atlas/shelves'
import { POOL_UNIT } from '#gpu-renderer/layout'
import { Pool } from '#gpu-renderer/render/pool'
import { TileCache } from '#gpu-renderer/render/tiles'

describe('pool', () => {
  test('allocates first fit and merges released runs', () => {
    const pool = new Pool(10)
    const a = pool.alloc(POOL_UNIT * 3)
    const b = pool.alloc(1)
    const c = pool.alloc(POOL_UNIT * 6)
    expect([a?.unit, b?.unit, c?.unit]).toEqual([0, 3, 4])
    expect(pool.alloc(1)).toBeNull()
    if (!a || !b) throw new Error('allocated')
    pool.release(a)
    pool.release(b)
    expect(pool.used).toBe(6)
    // The two released runs merged into one of four units.
    expect(pool.alloc(POOL_UNIT * 4)?.unit).toBe(0)
  })
})

describe('shelves', () => {
  test('packs rows and refuses what does not fit', () => {
    const shelves = new Shelves(64)
    expect(shelves.alloc(32, 16)).toEqual({ x: 0, y: 0 })
    expect(shelves.alloc(32, 16)).toEqual({ x: 32, y: 0 })
    expect(shelves.alloc(10, 10)).toEqual({ x: 0, y: 16 })
    expect(shelves.alloc(65, 1)).toBeNull()
    expect(shelves.alloc(64, 64)).toBeNull()
    shelves.reset()
    expect(shelves.alloc(64, 64)).toEqual({ x: 0, y: 0 })
  })
})

describe('tile cache', () => {
  test('drops one scope without touching another sharing its digits', () => {
    const cache = new TileCache(4)
    const put = (scope: string) => {
      const slot = cache.alloc()
      const [t] = cache.keys(scope, 1, { minX: 0, minY: 0, maxX: 1, maxY: 1 })
      cache.tiles.set(t.key, { ...t, slot, scope, lastUsed: 0, stale: false })
    }
    put('s1:')
    put('s10:')
    cache.dropScope('s1:')
    expect([...cache.tiles.values()].map((tile) => tile.scope)).toEqual(['s10:'])
  })

  test('never evicts a tile drawn from this frame', () => {
    const cache = new TileCache(1)
    cache.frame = 5
    const slot = cache.alloc()
    const [t] = cache.keys('s1:', 1, { minX: 0, minY: 0, maxX: 1, maxY: 1 })
    cache.tiles.set(t.key, { ...t, slot, scope: 's1:', lastUsed: 5, stale: false })
    expect(cache.alloc()).toBe(-1)
    cache.frame = 6
    expect(cache.alloc()).toBe(slot)
  })
})
