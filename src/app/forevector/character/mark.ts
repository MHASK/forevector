import { gridOf, INK, looping, picture, type Frame, type Grid, type Ink, type Size } from './ascii'
import { buildMaterial, partAt, sampleSurface, type Material, type SurfaceInk } from './light'
import {
  parsePath,
  plot,
  polyline,
  SAMPLES_ACROSS,
  SAMPLES_DOWN,
  scratchRaster,
  type Polygon,
  type Raster
} from './raster'

/**
 * The mark in characters, waiting. Its three shapes sit in a 48 by 48 box, turned into
 * place as `assets/brand/mark.svg` draws them: the pill, the dot beside its top, and the play
 * triangle under the dot. Nothing is playing, so the triangle rests dimmed, and the dot breathes:
 * a little larger and brighter, then back, slowly. The pill never moves.
 */
const PILL =
  'M3.69 13.73C2.65 9.43 5.3 5.11 9.6 4.08C13.89 3.05 18.21 5.7 19.24 9.99L25.31 35.27C26.35 39.57 23.7 43.89 19.4 44.92C15.11 45.95 10.79 43.3 9.76 39.01Z'
const DOT_PATH =
  'M22.72 8.75C22.72 5.43 25.4 2.75 28.72 2.75C32.03 2.75 34.72 5.43 34.72 8.75C34.72 12.06 32.03 14.75 28.72 14.75C25.4 14.75 22.72 12.06 22.72 8.75Z'
const TRIANGLE =
  'M25.62 21.57C25.11 19.43 27.01 17.48 29.16 17.94L42.1 20.68C44.38 21.16 45.26 23.94 43.68 25.65L33.93 36.18C32.3 37.94 29.37 37.17 28.81 34.84Z'

/** The dot's centre and radius in the box. */
const DOT = { x: 28.72, y: 8.75, r: 6 }
/** The box, in figure units. */
const BOX = 48

/** The parts by their place in the material, from 1, with each outline's ink and strength. */
const DOT_PART = 2
const TRIANGLE_PART = 3
const PARTS: readonly { d: string; ink: Ink; value: number }[] = [
  { d: PILL, ink: INK.plain, value: 0.92 },
  { d: DOT_PATH, ink: INK.plain, value: 0.92 },
  { d: TRIANGLE, ink: INK.dim, value: 0.6 }
]

/** Light on its surface, as the other figures have; the resting triangle is lit at half. */
const LOOK: SurfaceInk = { floor: 0.03, gain: 0.25, curve: 1.25 }
const RESTING = 0.5

/** One breath of the dot, in seconds, and how much it swells and brightens at the top of it. */
const MARK_BREATH = 4.8
const SWELL = 0.035
const GLOW = 0.2

/** Outlines are this many column widths thick. */
const OUTLINE = 0.3

/** Wider than the mark, so it sits centred with room either side. */
const MARK_ASPECT = 1.75

let material: Material | null = null
let outlines: Polygon[][] | null = null

function markMaterial(): Material {
  material ??= buildMaterial(BOX, BOX, [
    { d: PILL, round: 5 },
    { d: DOT_PATH, round: 3.5 },
    { d: TRIANGLE, round: 3, ink: INK.dim, tone: 0.8 }
  ])
  return material
}

function markOutlines(): Polygon[][] {
  outlines ??= PARTS.map((part) => parsePath(part.d))
  return outlines
}

/** Where the mark sits: `x`, `y` its box's top left in cells, `s` columns per figure unit. */
interface MarkPlace {
  x: number
  y: number
  s: number
}

/** The largest place for the mark in a box of `cols` by `rows`, centred, with a cell to spare. */
function fitMark(cols: number, rows: number): MarkPlace {
  const s = Math.min((cols - 2) / BOX, ((rows - 1) * 2) / BOX)
  return { s, x: (cols - BOX * s) / 2, y: (rows - (BOX * s) / 2) / 2 }
}

/** Where a point drawn now comes from on the mark at rest: the dot's own points scale back. */
const back = { u: 0, v: 0 }
function unswell(u: number, v: number, swell: number): void {
  const du = u - DOT.x
  const dv = v - DOT.y
  if (du * du + dv * dv < (DOT.r * 1.4) ** 2) {
    u = DOT.x + du / swell
    v = DOT.y + dv / swell
  }
  back.u = u
  back.v = v
}

/** How much of its light a part takes now: the dot glows with its breath, the triangle rests. */
function lightOn(part: number, glow: number): number {
  if (part === DOT_PART) return glow
  if (part === TRIANGLE_PART) return RESTING
  return 1
}

function drawMark(r: Raster, place: MarkPlace, t: number): void {
  const m = markMaterial()
  const breath = (1 - Math.cos(((t % MARK_BREATH) / MARK_BREATH) * Math.PI * 2)) / 2
  const swell = 1 + SWELL * breath
  const glow = 1 + GLOW * breath
  const left = Math.max(0, Math.floor(place.x * SAMPLES_ACROSS))
  const right = Math.min(r.w, Math.ceil((place.x + BOX * place.s) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor(place.y * SAMPLES_DOWN))
  const bottom = Math.min(r.h, Math.ceil((place.y + (BOX * place.s) / 2) * SAMPLES_DOWN))
  for (let py = top; py < bottom; py++) {
    const v = (((py + 0.5) / SAMPLES_DOWN - place.y) * 2) / place.s
    for (let px = left; px < right; px++) {
      unswell(((px + 0.5) / SAMPLES_ACROSS - place.x) / place.s, v, swell)
      const part = partAt(m, back.u, back.v)
      const { value: lit, ink } = sampleSurface(m, back.u, back.v, LOOK)
      const value = lit * lightOn(part, glow)
      const i = py * r.w + px
      if (value > 0.01 && value > r.v[i]) {
        r.v[i] = value
        r.ink[i] = ink
      }
    }
  }
  const toCells = (polygon: Polygon, scale: number): number[] => {
    const out: number[] = []
    for (let k = 0; k <= polygon.length; k += 2) {
      const u = polygon[k % polygon.length]
      const v = polygon[(k + 1) % polygon.length]
      const su = scale === 1 ? u : DOT.x + (u - DOT.x) * scale
      const sv = scale === 1 ? v : DOT.y + (v - DOT.y) * scale
      out.push(place.x + su * place.s, place.y + (sv * place.s) / 2)
    }
    return out
  }
  markOutlines().forEach((polygons, index) => {
    const { ink, value } = PARTS[index]
    const scale = index + 1 === DOT_PART ? swell : 1
    const strength = index + 1 === DOT_PART ? Math.min(1, value * glow) : value
    for (const polygon of polygons) polyline(r, toCells(polygon, scale), OUTLINE, strength, ink)
  })
}

/**
 * The mark waiting, in characters: the triangle dimmed, the dot breathing. Fills any grid; finer
 * grids get finer detail. At `t` 0 the dot is at rest, the frame to hold under reduced motion.
 */
export const markFrame: Frame = picture(
  MARK_ASPECT,
  looping(MARK_BREATH, 24, (t: number, size: Size): Grid => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'mark')
    drawMark(r, fitMark(size.cols, size.rows), t)
    plot(g, r)
    return g
  })
)
