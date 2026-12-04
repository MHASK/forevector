import {
  ease,
  easeOut,
  gridOf,
  INK,
  lerp,
  progress,
  wave,
  type Grid,
  type Ink,
  type Size
} from '../ascii'
import {
  DINO_BREATH,
  dinoBlink,
  dinoGround,
  drawDino,
  drawDinoEye,
  type DinoPlace,
  type DinoPose
} from '../dino'
import {
  fillPolygons,
  frameRect,
  line,
  plot,
  polyline,
  rect,
  ring,
  scratchRaster,
  type Raster
} from '../raster'
import { arrowCursor, canvasDots, handles } from './props'
import { HERO_STEPS, present, stepIndex, type HeroScene } from './scene'

/**
 * Forevector: option A, the dino reacting to each step. Sign in: a door stands ajar beside it,
 * light spilling across the floor. Team: two teammates' pointers come in and play around it, and
 * it looks up, tail going. AI: an agent's scan line passes over it and leaves it selected. Start:
 * the canvas comes up behind it and you click its frame, ready.
 */

/** How it stands at each step: looking up, tail going. */
const POSES: readonly Required<Pick<DinoPose, 'lift' | 'wag'>>[] = [
  { lift: 0, wag: 0 },
  { lift: 0.35, wag: 0.9 },
  { lift: 0.2, wag: 0.2 },
  { lift: 0.12, wag: 0.6 }
]

function placeFor(size: Size): DinoPlace {
  const s = Math.min(((size.rows - 1) * 2) / 70, (size.cols * 0.5) / 100)
  return { s, x: size.cols * 0.36 - 50 * s, y: size.rows - 1 - (67 * s) / 2 }
}

/** The door, ajar, right of the dino: light in its opening and a little across the floor. */
function door(r: Raster, size: Size, place: DinoPlace, t: number, alpha: number): void {
  const floor = size.rows - 1
  const h = Math.min(size.rows - 3, Math.round(size.rows * 0.72))
  const w = Math.max(5, Math.round(h * 0.75))
  const x0 = Math.round(size.cols * 0.7)
  const y0 = floor - h
  const flicker = 0.9 + 0.1 * wave(t, 1.7)
  // Light in the opening, brightest low down where it meets the floor.
  for (let k = 0; k < h; k++) {
    const y = y0 + 1 + k
    rect(r, x0 + 1, y, w - 1, 1, (0.02 + 0.05 * (k / h)) * alpha * flicker, INK.dim)
  }
  // Spilled on the floor towards the dino, fading.
  const reach = Math.max(4, x0 - (place.x + 96 * place.s))
  fillPolygons(
    r,
    [
      [
        x0 + 1,
        floor - 0.2,
        x0 + w,
        floor - 0.2,
        x0 + w - reach * 0.4,
        floor + 0.6,
        x0 - reach,
        floor + 0.6
      ]
    ],
    0.05 * alpha * flicker,
    INK.dim
  )
  box(r, x0, y0, x0 + w, floor, 0.9 * alpha)
  // The door swung out on its hinge at the right, seen nearly edge on.
  const hinge = x0 + w + 0.5
  const out = hinge + w * 0.42
  const leaf = [hinge, y0 + 0.5, out, y0 - 0.6, out, floor + 0.2, hinge, floor + 0.5]
  fillPolygons(r, [leaf], 0.04 * alpha, INK.plain)
  polyline(r, [...leaf, leaf[0], leaf[1]], 0.24, 0.9 * alpha, INK.plain)
  // Its keyhole.
  const kx = (hinge + out) / 2
  const ky = y0 + h * 0.55
  ring(r, kx, ky, 0.55, 0.55, 0.2, alpha, INK.accent)
  line(r, kx, ky + 0.3, kx, ky + 0.9, 0.22, alpha, INK.accent)
}

/** A box's outline through the middle of its edge cells, `x0`..`x1`, `y0`..`y1`. */
function box(
  r: Raster,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  value: number,
  ink: Ink = INK.plain
) {
  frameRect(r, x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0, 0.24, value, ink)
}

/** Where the dino's selection goes: round its figure, a cell clear. */
function bounds(place: DinoPlace, size: Size) {
  return {
    x0: Math.floor(place.x) - 1,
    y0: Math.max(0, Math.floor(place.y + (5 * place.s) / 2) - 1),
    x1: Math.ceil(place.x + 97 * place.s) + 1,
    y1: size.rows - 1
  }
}

/** Two teammates' pointers, coming in from the right and then circling near the dino's head. */
function teammates(
  r: Raster,
  size: Size,
  place: DinoPlace,
  t: number,
  since: number,
  alpha: number
) {
  const scale = pointer(size)
  for (let k = 0; k < 2; k++) {
    const arrive = easeOut(progress(t, since + 0.2 + k * 0.5, 1.2))
    const phase = t / (DINO_BREATH * 1.5) + k * 0.4
    const hx = place.x + (k ? 106 : 36) * place.s + Math.cos(phase * Math.PI * 2) * 4 * place.s
    const hy = place.y + ((k ? 6 : 10) * place.s) / 2 + Math.sin(phase * Math.PI * 4) * 0.8
    const x = lerp(size.cols + 4, hx, arrive)
    const y = lerp(k ? 1 : size.rows * 0.6, hy, arrive)
    arrowCursor(r, x, y, scale, k ? INK.plain : INK.bright, alpha)
  }
}

/** The agent's scan: a line passing over the dino, leaving a selection round it. */
function agent(
  r: Raster,
  size: Size,
  place: DinoPlace,
  t: number,
  since: number,
  alpha: number
): { blink: boolean } {
  const { x0, y0, x1, y1 } = bounds(place, size)
  const pass = DINO_BREATH * 1.5
  const p = ((t - since) % pass) / (pass * 0.6)
  const x = lerp(x0, x1 + 1, p)
  if (p < 1 && alpha > 0.5) line(r, x, y0, x, y1 + 1, 0.24, 0.9, INK.accent)
  const selected = progress(t, since + pass * 0.6, 0.3)
  if (selected * alpha > 0.5) box(r, x0, y0, x1, y1, 0.8, INK.accent)
  return { blink: p > 0.55 && p < 0.7 }
}

/** Pointers' size: a little over a cell across at small sizes, more on a big hero. */
const pointer = (size: Size): number => Math.max(0.6, Math.min(1.1, size.rows / 22))

export function dinoHeroFrame(scene: HeroScene): (t: number, size: Size) => Grid {
  return (t, size) => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'hero-dino')
    const place = placeFor(size)
    const weights = HERO_STEPS.map((_, i) => present(scene, i, t))
    // Its pose moves from the last step's to this one's.
    const now = stepIndex(scene.step)
    const was = scene.from === null ? now : stepIndex(scene.from)
    const turn = ease(progress(t, scene.at, 0.9))
    const pose: DinoPose = {
      lift: lerp(POSES[was].lift, POSES[now].lift, turn),
      wag: lerp(POSES[was].wag, POSES[now].wag, turn),
      blink: dinoBlink(t)
    }
    if (weights[3] > 0) {
      const bottom = size.rows - 1
      canvasDots(g, weights[3], (_, y) => y < bottom)
    }
    if (weights[0] > 0) door(r, size, place, t, weights[0])
    dinoGround(g, r, place, 1, size.cols - 1)
    drawDino(r, place, t, pose)
    if (weights[1] > 0)
      teammates(r, size, place, t, scene.step === 'team' ? scene.at : 0, weights[1])
    let blink = pose.blink
    if (weights[2] > 0) {
      const scan = agent(r, size, place, t, scene.step === 'ai' ? scene.at : 0, weights[2])
      blink ||= scan.blink
    }
    // Start: its frame on the canvas, and you clicking its corner.
    const frame = weights[3]
    const { x0: fx0, y0: fy0, x1: fx1, y1: fy1 } = bounds(place, size)
    if (frame > 0) {
      box(r, fx0 - 1, fy0, fx1 + 1, fy1, 0.85 * frame)
      const since = scene.step === 'start' ? scene.at : 0
      const click = ((t - since - 0.6) % DINO_BREATH) / DINO_BREATH
      const arrive = easeOut(progress(t, since, 0.8))
      const cx = lerp(size.cols - 2, fx1 + 1.5, arrive)
      const cy = lerp(size.rows * 0.8, fy0 + 0.5, arrive)
      if (arrive >= 1 && click >= 0 && click < 0.4) {
        const grow = click / 0.4
        ring(
          r,
          fx1 + 1.5,
          fy0 + 0.5,
          0.8 + grow * 3,
          0.8 + grow * 3,
          0.2,
          (1 - grow) * frame,
          INK.accent
        )
      }
      arrowCursor(r, cx, cy, pointer(size), INK.bright, frame)
    }
    plot(g, r)
    drawDinoEye(g, place, t, { ...pose, blink })
    if (weights[2] * progress(t, (scene.step === 'ai' ? scene.at : 0) + 3.2, 0.3) > 0.5) {
      const { x0, y0, x1, y1 } = bounds(place, size)
      handles(g, x0, y0, x1, y1)
    }
    if (frame > 0.5) handles(g, fx0 - 1, fy0, fx1 + 1, fy1, INK.plain)
    return g
  }
}
