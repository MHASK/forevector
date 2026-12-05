import { POOL_UNIT } from '#gpu-renderer/layout'
import type { PoolAllocation } from '#gpu-renderer/scene/blocks'

/** First-fit allocation of instance runs in the GPU pool, in units of POOL_UNIT instances. */
export class Pool {
  private free: Array<[unit: number, units: number]>
  used = 0

  constructor(readonly units: number) {
    this.free = [[0, units]]
  }

  alloc(instances: number): PoolAllocation | null {
    const units = Math.max(1, Math.ceil(instances / POOL_UNIT))
    for (let i = 0; i < this.free.length; i++) {
      const [start, length] = this.free[i]
      if (length < units) continue
      if (length === units) this.free.splice(i, 1)
      else this.free[i] = [start + units, length - units]
      this.used += units
      return { unit: start, units, first: start * POOL_UNIT }
    }
    return null
  }

  release(allocation: PoolAllocation): void {
    this.used -= allocation.units
    this.free.push([allocation.unit, allocation.units])
    this.free.sort((a, b) => a[0] - b[0])
    const merged: Array<[number, number]> = []
    for (const run of this.free) {
      const last = merged.at(-1)
      if (last && last[0] + last[1] === run[0]) last[1] += run[1]
      else merged.push([run[0], run[1]])
    }
    this.free = merged
  }
}
