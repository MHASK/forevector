import type { Ink } from './ascii'
import { fillPolygons, parsePath, type Polygon, type Raster } from './raster'

/**
 * Forevector: flat shapes given depth. Each part of a figure is drawn once, finely, then puffed up
 * like a cushion (height rises from its edge, rounded), lit from the upper left and in front, and
 * stacked back to front, with a little shadow where a nearer part overlaps a farther one. The
 * result is a material: tone, coverage, ink colour and which part is in front, which a picture
 * samples every frame (bent by its motion) and reads back as characters. Outlines are the
 * picture's own strokes, drawn over it (`partAt` says where a nearer part hides one).
 */
export interface Part {
  /** The part's outline, an SVG path in the figure's units. */
  d: string
  /** How far in from its edge the part rounds up to full height, in figure units. */
  round: number
  /** Ink colour. */
  ink?: Ink
  /** How bright it is lit at most, from 0 to 1. */
  tone?: number
  /** Darkens what lies behind it near its edge. */
  shadow?: number
}

export interface Material {
  /** Figure units across and down. */
  width: number
  height: number
  /** Samples per figure unit. */
  res: number
  w: number
  h: number
  tone: Float32Array
  cover: Float32Array
  ink: Uint8Array
  /** Which part is in front at each sample, counting from 1; 0 is nothing. */
  part: Uint8Array
}

/** The light: from the upper left, a little in front. */
const LIGHT = normalize([-0.55, -0.7, 0.75])
const HALF = normalize([LIGHT[0], LIGHT[1], LIGHT[2] + 1])

function normalize(v: number[]): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2])
  return [v[0] / length, v[1] / length, v[2] / length]
}

/**
 * Squared distance in one line (Felzenszwalb and Huttenlocher), in place, for the distance field.
 */
function distance1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
  }
}

/** For each sample, how far it is (in samples) from the nearest sample where `inside` is false. */
export function distanceInside(inside: (i: number) => boolean, w: number, h: number): Float32Array {
  const BIG = 1e12
  const grid = new Float64Array(w * h)
  for (let i = 0; i < w * h; i++) grid[i] = inside(i) ? BIG : 0
  const n = Math.max(w, h)
  const f = new Float64Array(n)
  const d = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
    distance1d(f, h, d, v, z)
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x]
    distance1d(f, w, d, v, z)
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x]
  }
  const out = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(grid[i])
  return out
}

/** A fine raster of one part's coverage. */
function coverage(polygons: readonly Polygon[], w: number, h: number, res: number): Raster {
  const r: Raster = {
    w,
    h,
    v: new Float32Array(w * h),
    ink: new Uint8Array(w * h),
    edge: new Uint8Array(w * h)
  }
  fillPolygons(r, polygons, 1, 0, { a: 1, b: 1, c: 0, d: 0 }, 'over', [res, res])
  return r
}

/**
 * Builds a figure's material from its parts, back to front. Costs a few tens of milliseconds
 * once; pictures keep the result.
 */
export function buildMaterial(
  width: number,
  height: number,
  parts: readonly Part[],
  res = 3
): Material {
  const w = Math.ceil(width * res)
  const h = Math.ceil(height * res)
  const m: Material = {
    width,
    height,
    res,
    w,
    h,
    tone: new Float32Array(w * h),
    cover: new Float32Array(w * h),
    ink: new Uint8Array(w * h),
    part: new Uint8Array(w * h)
  }
  for (const [index, part] of parts.entries()) {
    const shape = coverage(parsePath(part.d), w, h, res)
    const inside = distanceInside((i) => shape.v[i] >= 0.5, w, h)
    const outside = part.shadow ? distanceInside((i) => shape.v[i] < 0.5, w, h) : null
    const radius = part.round * res
    const top = part.tone ?? 1
    const height = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) {
      const q = Math.min(1, inside[i] / radius)
      height[i] = radius * Math.sqrt(1 - (1 - q) * (1 - q))
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        // A nearer part darkens what is behind it, close to its edge.
        if (outside && m.cover[i] > 0 && outside[i] > 0) {
          const near = Math.exp(-outside[i] / (res * 1.6))
          m.tone[i] *= 1 - (part.shadow ?? 0) * near
        }
        const a = shape.v[i]
        if (a <= 0) continue
        const hx = height[y * w + Math.min(w - 1, x + 1)] - height[y * w + Math.max(0, x - 1)]
        const hy = height[Math.min(h - 1, y + 1) * w + x] - height[Math.max(0, y - 1) * w + x]
        const n = normalize([-hx / 2, -hy / 2, 1])
        const diffuse = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])
        const shine = Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]) ** 18
        const tone = Math.min(1, top * (0.16 + 0.78 * diffuse + 0.35 * shine))
        m.tone[i] = m.tone[i] * (1 - a) + tone * a
        m.cover[i] = Math.min(1, m.cover[i] + a * (1 - m.cover[i]))
        if (a >= 0.5) {
          m.ink[i] = part.ink ?? 0
          m.part[i] = index + 1
        }
      }
    }
  }
  return m
}

/** Which part is in front at a point in figure units, counting from 1; 0 is nothing. */
export function partAt(m: Material, u: number, v: number): number {
  const x = Math.floor(u * m.res)
  const y = Math.floor(v * m.res)
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return 0
  return m.part[y * m.w + x]
}

/** How a figure's surface is read as ink. */
export interface SurfaceInk {
  /** Ink of the darkest and brightest surface. */
  floor: number
  gain: number
  /** Bends the tone: above 1 keeps shadows lighter and gathers ink where it is lit. */
  curve?: number
}

export interface SurfaceSample {
  value: number
  ink: Ink
}

const sample: SurfaceSample = { value: 0, ink: 0 }

/**
 * The figure's surface at a point in its units, bilinear. The sample is reused: read it before
 * sampling again.
 */
export function sampleSurface(m: Material, u: number, v: number, look: SurfaceInk): SurfaceSample {
  sample.value = 0
  sample.ink = 0
  const x = u * m.res - 0.5
  const y = v * m.res - 0.5
  if (x < -1 || y < -1 || x >= m.w || y >= m.h) return sample
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  let tone = 0
  let cover = 0
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1)
    const yy = y0 + (k >> 1)
    if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) continue
    const weight = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy)
    const i = yy * m.w + xx
    tone += m.tone[i] * m.cover[i] * weight
    cover += m.cover[i] * weight
  }
  if (cover <= 0.02) return sample
  const i =
    Math.max(0, Math.min(m.h - 1, Math.round(y))) * m.w +
    Math.max(0, Math.min(m.w - 1, Math.round(x)))
  sample.ink = m.ink[i] as Ink
  sample.value = (look.floor + look.gain * (tone / cover) ** (look.curve ?? 1)) * cover
  return sample
}
