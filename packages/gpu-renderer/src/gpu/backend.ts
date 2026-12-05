import type { ImageUpload } from '#gpu-renderer/atlas/images'
import type { IslandUpload } from '#gpu-renderer/atlas/islands'
import type { MaskUpload } from '#gpu-renderer/atlas/masks'

/** Fixed GPU allocations, made once from the memory budget. */
export interface BackendPlan {
  poolBytes: number
  maskPages: number
  thumbPages: number
  fullPages: number
  islandPages: number
  cacheSlots: number
}

/** Device pixels per world unit, the pan in device pixels, and text settings. */
export interface DrawView {
  scale: number
  panX: number
  panY: number
  /** Glyphs drawn smaller than this many device pixels are left to greek bars. */
  glyphMin: number
  gamma: number
}

export type PassItem =
  | { ranges: Array<[first: number, count: number]> }
  | { quads: [first: number, count: number]; exact: boolean }

export interface Pass {
  /** The screen, or a cache slot (a 512² layer). */
  target: 'screen' | { slot: number }
  view: DrawView
  clear: readonly [number, number, number, number]
  items: PassItem[]
}

export type TableName = 'groups' | 'clips' | 'masks' | 'images' | 'islands'

export interface GpuBackend {
  readonly name: 'webgpu' | 'webgl2'
  readonly cacheSlots: number
  /** Bytes allocated on the GPU, by kind. */
  readonly bytes: Record<string, number>
  /** Milliseconds the pipelines took to compile. */
  readonly compileMs: number
  resize(width: number, height: number): void
  /** Uploads a whole table, growing it as needed. */
  setTable(name: TableName, data: Float32Array): void
  /** Uploads floats [from, to) of a table. */
  writeTable(name: TableName, data: Float32Array, from: number, to: number): void
  /** Writes instances from instance `first` of the pool. */
  writePool(first: number, data: Float32Array): void
  uploadMask(upload: MaskUpload): void
  uploadImage(upload: ImageUpload): void
  uploadIsland(upload: IslandUpload): void
  /** Encodes and submits the frame's passes; the draw calls made. */
  submit(passes: Pass[], quads: Float32Array): number
  /** GPU milliseconds of frames finished since the last call. */
  takeGpuTimes(): number[]
  /** Whether the device is gone, so the classic renderer takes over. */
  lost(): boolean
  dispose(): void
}

export function totalBytes(backend: GpuBackend): number {
  let total = 0
  for (const value of Object.values(backend.bytes)) total += value
  return total
}
