import {
  ease,
  gridOf,
  INK,
  looping,
  picture,
  set,
  wave,
  type Frame,
  type Grid,
  type Ink,
  type Size
} from './ascii'
import {
  buildMaterial,
  distanceInside,
  partAt,
  sampleSurface,
  type Material,
  type SurfaceInk
} from './light'
import {
  ellipse,
  parsePath,
  plot,
  polyline,
  SAMPLES_ACROSS,
  SAMPLES_DOWN,
  scratchRaster,
  type Polygon,
  type Raster
} from './raster'

/** Forevector: the Tomadora dino as paths in a 100 by 70 box, for drawings and character art. */
export const DINO_PATH =
  'M2 54C14 48 22 40 32 35C40 31 50 30 58 31C62 31 64 28 65 24L66 15C67 9 73 7 80 7C88 7 95 10 96 15L96 20C96 23 94 25 91 25L79 25L90 28C88 31 82 32 77 31C74 33 73 37 73 41C73 47 70 51 66 53L66 64L71 64L71 67L60 67L60 55C54 57 46 57 40 55L40 64L45 64L45 67L34 67L34 54C26 55 14 56 2 54Z'
/** The spikes along its back, filled. */
export const DINO_SPIKES_PATH =
  'M34 34L37 28.5L40 32.3ZM42 31.8L45 26L48 30.8ZM50 30.4L53 24.8L56 30.6ZM58 31L61 26L63.4 29.4Z'
/** The spikes as open strokes, for hairline drawings. */
export const DINO_SPIKES_LINE =
  'M34 34L37 28.5L40 32.3M42 31.8L45 26L48 30.8M50 30.4L53 24.8L56 30.6M58 31L61 26L63.4 29.4'
export const DINO_ARM_PATH = 'M71 42.5L78 44.5L77 47L71 45.8Z'

/**
 * The figure the character art lights, in the same box, back to front: the far leg, the body
 * (head and tail with it), the plates along its back, the near leg, the near thigh rounding over
 * it, and the arm.
 */
const FAR_LEG =
  'M57 49C61 48 66 50 66.5 54C67 57 65.5 60 65.6 63.6C68 63.8 71 64.6 71.4 67L60.2 67C60 64 60.8 60 60.2 57C58 55.6 56.4 52 57 49Z'
const BODY =
  'M2 54C14 48 22 40 32 35C40 31 50 30 58 31C62 31 64 28 65 24L66 15C67 9 73 7 80 7C88 7 95 10 96 15L96 20C96 23 94 25 91 25L79 25L90 28C88 31 82 32 77 31C74 33 73 37 73 41C73 47 70 51 66 53L64 55C54 57 46 57 40 55L36 55C26 55 14 56 2 54Z'
const PLATES =
  'M30.5 37L34 29.6L38 33.6ZM39 32.6L43.2 24.8L47.6 31.2ZM48.4 30.6L52.6 23.2L56.8 30.6ZM57.4 31L61.2 24.4L64.2 29.2Z'
const NEAR_LEG =
  'M33 50L41 50C41.6 54 40.6 58 40.4 63.6C42.8 63.8 45.2 64.6 45.6 67L34.2 67C34.4 63 34.6 59 34.2 56C33.6 54 33 52 33 50Z'
const THIGH = 'M30 46C31 40 37 37 43 38C49 39 51 44 50 49C49 54 44 57 38 57C33 57 29 52 30 46Z'
const ARM = 'M70 41.2C73.5 41.4 77 42.8 79.4 44.6L78.4 46.8C76 46 73 45.8 70.4 46.2Z'

/** Each part, its outline's ink, and its place in the stack (its material part, from 1). */
export const DINO_PARTS: readonly { d: string; ink: Ink; part: number }[] = [
  { d: FAR_LEG, ink: INK.shade, part: 1 },
  { d: BODY, ink: INK.plain, part: 2 },
  { d: PLATES, ink: INK.plain, part: 3 },
  { d: NEAR_LEG, ink: INK.plain, part: 4 },
  { d: THIGH, ink: INK.plain, part: 5 },
  { d: ARM, ink: INK.plain, part: 6 }
]

/** Lines drawn on it, in figure units: features, claws, toes and folds. */
export const DINO_MARKS: readonly { points: readonly number[]; ink: Ink }[] = [
  // The mouth, back from the notch in the jaw, and a nostril.
  { points: [90.5, 25, 79, 25, 75.4, 23], ink: INK.plain },
  { points: [92.4, 11.6, 93.8, 12.4], ink: INK.plain },
  // The brow over the eye.
  { points: [77.4, 10.6, 81, 9.6, 86.2, 10.4], ink: INK.plain },
  // Claws on the arm; toes.
  { points: [78.8, 45.4, 80.6, 46.8], ink: INK.plain },
  { points: [40.6, 64.6, 40.6, 67], ink: INK.plain },
  { points: [66.6, 64.6, 66.6, 67], ink: INK.shade },
  // Folds along the tail and at the neck.
  { points: [10, 50.8, 19, 46], ink: INK.dim },
  { points: [21, 47.2, 28, 42.8], ink: INK.dim },
  { points: [69.4, 33, 70.8, 37.6], ink: INK.dim }
]

/** Its surface is light: a dusting in shadow, mid ink where lit; its outlines are drawn strong. */
const DINO_INK: SurfaceInk = { floor: 0.03, gain: 0.25, curve: 1.25 }

/** Where its eye is, in the figure's units. */
export const DINO_EYE = { x: 82, y: 13.4 }

let material: Material | null = null
let outlines: { polygons: Polygon[]; ink: Ink; part: number }[] | null = null

function dinoMaterial(): Material {
  material ??= buildMaterial(100, 70, [
    { d: FAR_LEG, round: 2.6, tone: 0.62, ink: INK.shade },
    { d: BODY, round: 7.5 },
    { d: PLATES, round: 1.6, tone: 0.95, shadow: 0.35 },
    { d: NEAR_LEG, round: 2.4, shadow: 0.3 },
    { d: THIGH, round: 5.5, shadow: 0.45 },
    { d: ARM, round: 1.4, shadow: 0.5 }
  ])
  return material
}

/** Where the figure can be while it moves: within this many units of it at rest. */
const MOTION_REACH = 6
let near: Uint8Array | null = null
const sampleLists = new Map<string, Int32Array>()

/**
 * The raster samples the dino can reach at `place`, worked out once per size, so a frame samples
 * the figure and nothing around it.
 */
function samplesNear(r: Raster, place: DinoPlace): Int32Array {
  const key = `${r.w}x${r.h}:${place.x.toFixed(3)},${place.y.toFixed(3)},${place.s.toFixed(4)}`
  const known = sampleLists.get(key)
  if (known) return known
  const m = dinoMaterial()
  if (!near) {
    const distance = distanceInside((i) => m.part[i] === 0, m.w, m.h)
    near = new Uint8Array(m.w * m.h)
    for (let i = 0; i < m.w * m.h; i++) near[i] = distance[i] <= MOTION_REACH * m.res ? 1 : 0
  }
  const list: number[] = []
  const left = Math.max(0, Math.floor((place.x - MOTION_REACH * place.s) * SAMPLES_ACROSS))
  const right = Math.min(r.w, Math.ceil((place.x + 106 * place.s) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor((place.y - 4 * place.s) * SAMPLES_DOWN))
  const bottom = Math.min(r.h, Math.ceil((place.y + 37 * place.s) * SAMPLES_DOWN))
  for (let py = top; py < bottom; py++) {
    const v = (((py + 0.5) / SAMPLES_DOWN - place.y) * 2) / place.s
    const y = Math.floor(v * m.res)
    if (y < 0 || y >= m.h) continue
    for (let px = left; px < right; px++) {
      const x = Math.floor((((px + 0.5) / SAMPLES_ACROSS - place.x) / place.s) * m.res)
      if (x >= 0 && x < m.w && near[y * m.w + x]) list.push(py * r.w + px)
    }
  }
  if (sampleLists.size > 8) sampleLists.clear()
  const made = Int32Array.from(list)
  sampleLists.set(key, made)
  return made
}

function dinoOutlines() {
  outlines ??= DINO_PARTS.map((part) => ({ ...part, polygons: parsePath(part.d) }))
  return outlines
}

/** One breath, in seconds; the loop is two breaths, so every motion comes round together. */
export const DINO_BREATH = 3.6
export const DINO_LOOP = DINO_BREATH * 2

/** What the dino is doing beyond breathing. */
export interface DinoPose {
  /** Looks back over its shoulder, 0 to 1. */
  glance?: number
  /** Eye closed. */
  blink?: boolean
  /** Raises its head, 0 to 1 (looking up at something). */
  lift?: number
  /** Swings its tail harder, 0 to 1. */
  wag?: number
}

/** Its eye shuts briefly twice a loop, a double blink the second time. */
export function dinoBlink(t: number): boolean {
  const local = ((t % DINO_LOOP) + DINO_LOOP) % DINO_LOOP
  return (
    (local > 2.42 && local < 2.56) ||
    (local > 6.02 && local < 6.14) ||
    (local > 6.3 && local < 6.42)
  )
}

/** Where the dino stands: `x`, `y` its box's top left in cells, `s` columns per figure unit. */
export interface DinoPlace {
  x: number
  y: number
  s: number
}

/** The largest place for the dino in a box of `cols` by `rows`, feet on its bottom row. */
export function fitDino(cols: number, rows: number, margin = 1): DinoPlace {
  const s = Math.min((cols - margin * 2) / 100, ((rows - 1) * 2) / 67)
  return { s, x: (cols - 100 * s) / 2, y: rows - 1 - (67 * s) / 2 }
}

/** Where a motion puts its answer, so drawing a frame allocates nothing per sample. */
const back = { u: 0, v: 0 }

/**
 * The inverse of the dino's motion at `t`: for a point where something is drawn now, the point of
 * the still figure that is there. The chest rises with each breath and the head follows a beat
 * later; the tail sways in a wave from its root. Answers in `back`.
 */
function motion(t: number, pose: DinoPose): (u: number, v: number) => void {
  const rise = 1 + 0.016 * wave(t, DINO_BREATH)
  const nod = 0.022 * wave(t, DINO_BREATH, -0.12) - 0.14 * (pose.lift ?? 0)
  const sway = 1.5 + 1.8 * (pose.wag ?? 0)
  const phase = (t / DINO_BREATH) % 1
  return (u, v) => {
    // The body rises from the hips: points above them stretch a little with each breath.
    if (v < 56) v = 56 + (v - 56) / rise
    // The head nods, and lifts to look up.
    if (u > 60 && v < 36) {
      const angle = nod * ease((u - 60) / 10)
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const du = u - 66
      const dv = v - 31
      u = 66 + du * cos + dv * sin
      v = 31 - du * sin + dv * cos
    }
    // The tail sways in a wave travelling out from its root.
    if (u < 36) {
      const along = (36 - u) / 34
      v -= sway * along * along * Math.sin((phase - along * 0.35) * Math.PI * 2)
    }
    back.u = u
    back.v = v
  }
}

/** Where a point of the figure is drawn at `t`, for marks that follow it (the eye, a prop). */
export function dinoPoint(u: number, v: number, t: number, pose: DinoPose): [number, number] {
  return forward(motion(t, pose), u, v)
}

/** Undoes a motion by a few rounds of fixed-point search; the motion is small, so it settles fast. */
function forward(move: (u: number, v: number) => void, u: number, v: number): [number, number] {
  let x = u
  let y = v
  for (let k = 0; k < 4; k++) {
    move(x, y)
    x += u - back.u
    y += v - back.v
  }
  return [x, y]
}

/** Cell coordinates of a figure point at `place`. */
export const dinoCell = (place: DinoPlace, u: number, v: number): [number, number] => [
  place.x + u * place.s,
  place.y + (v * place.s) / 2
]

/** Outlines are this many column widths thick; marks a little less. */
const OUTLINE = 0.3
const MARK = 0.24

/** What of the dino to draw: its surface, as a part of its full ink, and its outlines and marks. */
export interface DinoLayers {
  surface?: number
  lines?: boolean
}

/**
 * Draws the dino into a raster at `place`, breathing at `t`: its figure lit and sampled through
 * its motion, then its outlines and marks stroked where they now are, each hidden where a nearer
 * part covers it. The eye and the ground are the caller's: `drawDinoEye` and `dinoGround`.
 */
export function drawDino(
  r: Raster,
  place: DinoPlace,
  t: number,
  pose: DinoPose = {},
  layers: DinoLayers = {}
): void {
  const { surface = 1, lines = true } = layers
  const m = dinoMaterial()
  const move = motion(t, pose)
  const samples = samplesNear(r, place)
  for (const i of samples) {
    const px = i % r.w
    const py = (i - px) / r.w
    move(
      ((px + 0.5) / SAMPLES_ACROSS - place.x) / place.s,
      (((py + 0.5) / SAMPLES_DOWN - place.y) * 2) / place.s
    )
    const { value: lit, ink } = sampleSurface(m, back.u, back.v, DINO_INK)
    const value = lit * surface
    if (value > 0.01 && value > r.v[i]) {
      r.v[i] = value
      r.ink[i] = ink
    }
  }
  if (!lines) return
  const toCells = (points: readonly number[]): number[] => {
    const out: number[] = []
    for (let k = 0; k + 1 < points.length; k += 2) {
      const [u, v] = forward(move, points[k], points[k + 1])
      out.push(place.x + u * place.s, place.y + (v * place.s) / 2)
    }
    return out
  }
  for (const outline of dinoOutlines()) {
    // A stroke shows unless a nearer part is in front where it falls.
    const shows = (x: number, y: number): boolean => {
      move((x - place.x) / place.s, ((y - place.y) * 2) / place.s)
      return partAt(m, back.u, back.v) <= outline.part
    }
    for (const polygon of outline.polygons) {
      const cells = toCells([...polygon, polygon[0], polygon[1]])
      polyline(r, cells, OUTLINE, 0.92, outline.ink, 'over', shows)
    }
  }
  for (const mark of DINO_MARKS) polyline(r, toCells(mark.points), MARK, 0.85, mark.ink)
}

/** The dino's eye: one accent cell, shut to a dash while it blinks. */
export function drawDinoEye(
  g: Grid,
  place: DinoPlace,
  t: number,
  pose: DinoPose = {},
  ink: Ink = INK.accent
): void {
  const [u, v] = dinoPoint(DINO_EYE.x - (pose.glance ?? 0) * 1.6, DINO_EYE.y, t, pose)
  const [x, y] = dinoCell(place, u, v)
  set(g, Math.floor(x), Math.floor(y), pose.blink ? '-' : 'o', ink)
}

/** The ground it stands on: a soft shadow under its feet and a dim line fading at both ends. */
export function dinoGround(g: Grid, r: Raster, place: DinoPlace, from = 0, to = g.w): void {
  const groundY = place.y + (67 * place.s) / 2
  ellipse(r, place.x + 52 * place.s, groundY - 0.15, 24 * place.s, 1.6 * place.s, 0.14, INK.faint)
  const row = Math.min(g.h - 1, Math.floor(groundY))
  for (let x = from; x < to; x++) {
    const edge = Math.min(x - from, to - 1 - x)
    set(g, x, row, edge < 3 ? '·' : '─', edge < 3 ? INK.faint : INK.dim)
  }
}

/** Columns per figure unit, at most, so a small grid still gets the whole dino. */
export const DINO_ASPECT = 100 / 76

/**
 * The dino in characters, breathing, blinking now and then and glancing back once a loop, on its
 * ground line. Fills any grid; finer grids get finer detail.
 */
export const dinoFrame: Frame = picture(
  DINO_ASPECT,
  looping(DINO_LOOP, 24, (t: number, size: Size): Grid => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'dino')
    const place = fitDino(size.cols, size.rows)
    const local = ((t % DINO_LOOP) + DINO_LOOP) % DINO_LOOP
    const glance = ease((local - 4.3) / 0.25) * (1 - ease((local - 5.2) / 0.3))
    const pose: DinoPose = { glance, blink: dinoBlink(t) }
    const groundRow = Math.min(g.h - 1, Math.floor(place.y + (67 * place.s) / 2))
    dinoGround(g, r, place)
    drawDino(r, place, t, pose)
    plot(g, r, { region: { x: 0, y: 0, w: g.w, h: groundRow } })
    drawDinoEye(g, place, t, pose)
    return g
  })
)

/** The kept name for the dino's width in cells at its old size; any width works now. */
export const DINO_COLUMNS = 96
