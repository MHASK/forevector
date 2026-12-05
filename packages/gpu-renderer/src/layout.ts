// The GPU scene's data layout, shared by the CPU side and both backends' shaders.
//
// An instance is 64 bytes, four vec4 of 32-bit words:
//   0  x, y, w, h                      f32, in its group's space
//   1  radii tl|tr, radii br|bl        f16 pairs
//      kind | align << 4 | flags << 8  u32
//      group                           u32
//   2  fill, stroke                    rgba8, straight alpha
//      clip                            u32 (0: none)
//      stroke weights top|right        f16 pair
//   3  key                             u32 (mask, image or island)
//      extra                           f32 (glyph size, greek line size)
//      node                            u32 (index in the page scene)
//      stroke weights bottom|left      f16 pair

export const INSTANCE_FLOATS = 16
export const INSTANCE_BYTES = INSTANCE_FLOATS * 4
/** A group's world matrix (a, b, c, d, tx, ty) and two spare floats. */
export const GROUP_FLOATS = 8
/** A clip: its box in its group, then group and parent clip, then its corner radii. */
export const CLIP_FLOATS = 12
/** A mask lookup row entry: atlas x, y, w, h, origin x, y, size it was drawn for, page code. */
export const MASK_ENTRY_FLOATS = 8
/** An image: thumbnail rect, full rect, then thumbnail page, full page, aspect, spare. */
export const IMAGE_FLOATS = 12
/** An island: atlas texel rect of the layer's box, then page + 1. */
export const ISLAND_FLOATS = 8

export const Kind = {
  RECT: 1,
  ELLIPSE: 2,
  IMAGE: 3,
  GLYPH: 5,
  GREEK: 6,
  ISLAND: 7
} as const
export type Kind = (typeof Kind)[keyof typeof Kind]

/** How much of a stroke lies outside the shape, as the shader reads it. */
export const Align = { INSIDE: 0, CENTER: 1, OUTSIDE: 2 } as const
export type Align = (typeof Align)[keyof typeof Align]

/** Instance flags. */
export const Flag = {
  /** An image fill in FIT mode: the whole image, letterboxed. */
  FIT: 1
} as const

/** Glyph mask sizes: device pixel sizes 1..48 exactly, then 2^(1/8) steps up to 512. */
export const BUCKETS = 76

export function bucketOf(px: number): number {
  if (px < 48.5) return Math.min(47, Math.max(0, Math.round(px) - 1))
  return Math.min(BUCKETS - 1, 47 + Math.max(1, Math.round(Math.log2(px / 48) * 8)))
}

export function bucketPx(bucket: number): number {
  return bucket < 48 ? bucket + 1 : 48 * 2 ** ((bucket - 47) / 8)
}

/** Island raster scales are √2 steps: level n draws at 2^(n/2) device pixels a unit. */
export function islandLevelOf(scale: number): number {
  return Math.ceil(Math.log2(Math.max(scale, 1 / 256)) * 2 - 1e-6)
}

export function islandLevelScale(level: number): number {
  return 2 ** (level / 2)
}

/** Cache tiles and frozen frames are this many device pixels a side. */
export const TILE = 512
export const MASK_PAGE = 2048
export const IMAGE_PAGE = 2048
export const ISLAND_PAGE = 2048
/** The largest island a single raster holds, a side. */
export const ISLAND_MAX = 2048

/** Instances a WebGL2 pool page holds: 4 MB. */
export const POOL_PAGE_INSTANCES = 65536
/** Pool allocation unit, instances. */
export const POOL_UNIT = 64

export const MB = 1 << 20

const scratch = new Float32Array(1)
const scratchBits = new Uint32Array(scratch.buffer)

/** `value` as IEEE half-float bits, rounded to nearest. */
export function toHalf(value: number): number {
  scratch[0] = value
  const bits = scratchBits[0]
  const sign = (bits >>> 16) & 0x8000
  const exponent = ((bits >>> 23) & 0xff) - 112
  const mantissa = bits & 0x7fffff
  if (exponent >= 31) return sign | 0x7c00
  if (exponent <= 0) {
    if (exponent < -10) return sign
    const shifted = (mantissa | 0x800000) >> (1 - exponent)
    return sign | ((shifted + 0x1000) >> 13)
  }
  return sign | ((exponent << 10) + ((mantissa + 0x1000) >> 13))
}

/** Two half-floats in one word, `low` in the low 16 bits. */
export function half2(low: number, high: number): number {
  return (toHalf(low) | (toHalf(high) << 16)) >>> 0
}

/** A colour as one rgba8 word, straight alpha, from 0..1 components. */
export function packColor(r: number, g: number, b: number, a: number): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
  return (c(r) | (c(g) << 8) | (c(b) << 16) | (c(a) << 24)) >>> 0
}
