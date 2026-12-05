import { half2, INSTANCE_FLOATS } from '#gpu-renderer/layout'

/** Where a block lives in the GPU instance pool. */
export interface PoolAllocation {
  unit: number
  units: number
  /** Its first instance. */
  first: number
}

/** A run of instances drawn with one call: a chunk's instances at one level of detail. */
export interface Block {
  F: Float32Array
  U: Uint32Array
  count: number
  gpu: PoolAllocation | null
  lastUsed: number
  /** The first layer it draws, and each layer's first instance from there (one past the last). */
  from: number
  starts: Int32Array
}

/** The fields of one instance; see `layout.ts`. */
export interface InstanceFields {
  kind: number
  x: number
  y: number
  w: number
  h: number
  radii?: readonly [number, number, number, number]
  weights?: readonly [number, number, number, number]
  align?: number
  flags?: number
  fill: number
  stroke?: number
  clip: number
  key?: number
  extra?: number
  group: number
  node: number
}

const NO_RADII = [0, 0, 0, 0] as const

/** Instances appended one by one into a buffer that grows, then sealed into a block. */
export class BlockWriter {
  private F = new Float32Array(INSTANCE_FLOATS * 64)
  private U = new Uint32Array(this.F.buffer)
  count = 0

  private grow() {
    const F = new Float32Array(this.F.length * 2)
    F.set(this.F)
    this.F = F
    this.U = new Uint32Array(F.buffer)
  }

  /** Appends `count` instances of `src` from its instance `first`. */
  copy(src: Float32Array, first: number, count: number): void {
    if (count <= 0) return
    while ((this.count + count) * INSTANCE_FLOATS > this.F.length) this.grow()
    this.F.set(
      src.subarray(first * INSTANCE_FLOATS, (first + count) * INSTANCE_FLOATS),
      this.count * INSTANCE_FLOATS
    )
    this.count += count
  }

  /** The instances written so far, as floats. */
  get floats(): Float32Array {
    return this.F.subarray(0, this.count * INSTANCE_FLOATS)
  }

  put(f: InstanceFields): void {
    if ((this.count + 1) * INSTANCE_FLOATS > this.F.length) this.grow()
    const o = this.count * INSTANCE_FLOATS
    const F = this.F
    const U = this.U
    const r = f.radii ?? NO_RADII
    const w = f.weights ?? NO_RADII
    F[o] = f.x
    F[o + 1] = f.y
    F[o + 2] = f.w
    F[o + 3] = f.h
    U[o + 4] = r[0] || r[1] ? half2(r[0], r[1]) : 0
    U[o + 5] = r[2] || r[3] ? half2(r[2], r[3]) : 0
    U[o + 6] = (f.kind | ((f.align ?? 0) << 4) | ((f.flags ?? 0) << 8)) >>> 0
    U[o + 7] = f.group
    U[o + 8] = f.fill
    U[o + 9] = f.stroke ?? 0
    U[o + 10] = f.clip
    U[o + 11] = w[0] || w[1] ? half2(w[0], w[1]) : 0
    U[o + 12] = f.key ?? 0
    F[o + 13] = f.extra ?? 0
    U[o + 14] = f.node
    U[o + 15] = w[2] || w[3] ? half2(w[2], w[3]) : 0
    this.count++
  }

  /** The block of what was written; `starts` gives each layer's first instance from `from`. */
  seal(from: number, starts: Int32Array): Block {
    const F = this.F.slice(0, Math.max(1, this.count) * INSTANCE_FLOATS)
    return {
      F,
      U: new Uint32Array(F.buffer),
      count: this.count,
      gpu: null,
      lastUsed: 0,
      from,
      starts
    }
  }
}
