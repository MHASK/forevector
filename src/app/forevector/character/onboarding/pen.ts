import {
  ease,
  easeOut,
  gridOf,
  INK,
  lerp,
  progress,
  set,
  wave,
  type Grid,
  type Ink,
  type Size
} from '../ascii'
import {
  DINO_BREATH,
  DINO_EYE,
  DINO_MARKS,
  DINO_PARTS,
  dinoBlink,
  dinoGround,
  drawDino,
  drawDinoEye,
  type DinoPlace
} from '../dino'
import { pathLength, pointAlong, subpath } from '../paths'
import { line, plot, polyline, scratchRaster } from '../raster'
import { arrowCursor, canvasDots, penCursor } from './props'
import { built, type HeroScene } from './scene'

/**
 * Forevector: option D, the dino drawn with the pen tool. Sign in: you trace its outline, anchor
 * by anchor, each new one pulling out its handles. Team: a teammate traces its legs, plates and
 * arm. AI: the agent puts in its eye, mouth, toes and folds in quick strokes. Start: the shape
 * fills and shades from tail to head, the anchors go, and it breathes.
 */

/** A path as the pen draws it: its points in figure units, and its anchors' places along them. */
interface Trace {
  points: number[]
  /** Each anchor: its point, how far along the path it is (0 to 1), and its handles if curved. */
  anchors: { x: number; y: number; at: number; handles: number[] }[]
}

/** Follows an SVG path's commands (M, L, C, Z, absolute) into a trace. */
function trace(d: string): Trace[] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+/gi) ?? []
  const out: Trace[] = []
  let points: number[] = []
  let corners: { x: number; y: number; index: number; handles: number[] }[] = []
  let x = 0
  let y = 0
  let i = 0
  const finish = () => {
    if (points.length < 4) return
    const whole = pathLength(points)
    let walked = 0
    const lengths = [0]
    for (let k = 2; k < points.length; k += 2) {
      walked += Math.hypot(points[k] - points[k - 2], (points[k + 1] - points[k - 1]) * 0.5)
      lengths.push(walked)
    }
    out.push({
      points,
      anchors: corners.map((c) => ({
        x: c.x,
        y: c.y,
        at: whole > 0 ? lengths[c.index] / walked : 0,
        handles: c.handles
      }))
    })
  }
  const number = () => Number(tokens[i++])
  while (i < tokens.length) {
    const command = tokens[i++].toUpperCase()
    if (command === 'M') {
      finish()
      x = number()
      y = number()
      points = [x, y]
      corners = [{ x, y, index: 0, handles: [] }]
    } else if (command === 'L') {
      x = number()
      y = number()
      points.push(x, y)
      corners.push({ x, y, index: points.length / 2 - 1, handles: [] })
    } else if (command === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [number(), number(), number(), number(), number(), number()]
      for (let k = 1; k <= 10; k++) {
        const s = k / 10
        const a = (1 - s) ** 3
        const b = 3 * (1 - s) ** 2 * s
        const c = 3 * (1 - s) * s * s
        const e = s ** 3
        points.push(a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3)
      }
      // The anchor's handles: the one it came in on, and its mirror going out.
      corners.push({
        x: x3,
        y: y3,
        index: points.length / 2 - 1,
        handles: [x2, y2, 2 * x3 - x2, 2 * y3 - y2]
      })
      x = x3
      y = y3
    } else if (command === 'Z') {
      points.push(points[0], points[1])
    }
  }
  finish()
  return out
}

/** Who traces what: you the body, a teammate the legs, plates and arm. */
const BODY = trace(DINO_PARTS[1].d)
const LIMBS = [DINO_PARTS[0], DINO_PARTS[3], DINO_PARTS[2], DINO_PARTS[5]].flatMap((part) =>
  trace(part.d)
)
const MARKS = DINO_MARKS.map((mark) => mark.points)

function placeFor(size: Size): DinoPlace {
  const s = Math.min(((size.rows - 1) * 2) / 70, (size.cols * 0.5) / 100)
  return { s, x: (size.cols - 100 * s) / 2, y: size.rows - 1 - (67 * s) / 2 }
}

/** A trace's points in cells at `place`. */
const cells = (points: readonly number[], place: DinoPlace): number[] =>
  points.map((v, k) => (k % 2 ? place.y + (v * place.s) / 2 : place.x + v * place.s))

export function penHeroFrame(scene: HeroScene): (t: number, size: Size) => Grid {
  return (t, size) => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'hero-pen')
    const place = placeFor(size)
    const steps = [0, 1, 2, 3].map((i) => built(scene, i, t))
    const filled = ease(progress(steps[3], 0.05, 0.7))
    const anchors = 1 - progress(steps[3], 0, 0.3)
    canvasDots(g, 1 - filled * 0.6)
    const scale = Math.max(0.45, Math.min(0.75, size.rows / 34))
    const points: [number, number, Ink][] = []
    /**
     * Draws traces `p` of the way along all of them together, as the pen goes, and collects their
     * anchors so far; the newest shows its handles. Answers where the pen is.
     */
    const collect = (traces: Trace[], p: number, ink: Ink): [number, number] | null => {
      const lengths = traces.map((item) => pathLength(item.points))
      const total = lengths.reduce((sum, n) => sum + n, 0)
      let left = p * total
      let pen: [number, number] | null = null
      traces.forEach((item, n) => {
        if (left <= 0) return
        const share = Math.min(1, left / lengths[n])
        left -= lengths[n]
        const path = cells(item.points, place)
        if (filled < 1) polyline(r, share >= 1 ? path : subpath(path, 0, share), 0.26, 0.9, ink)
        if (share < 1) pen = pointAlong(path, share)
        if (anchors <= 0.5) return
        const shown = item.anchors.filter((a) => a.at <= share + 1e-6)
        shown.forEach((a, k) => {
          const [ax, ay] = cells([a.x, a.y], place)
          const newest = share < 1 && k === shown.length - 1
          points.push([ax, ay, newest ? INK.accent : INK.bright])
          if (newest && a.handles.length) {
            const [h1x, h1y, h2x, h2y] = cells(a.handles, place)
            line(r, h1x, h1y, h2x, h2y, 0.18, 0.6, INK.dim)
            points.push([h1x, h1y, INK.dim], [h2x, h2y, INK.dim])
          }
        })
      })
      return pen
    }
    // Start: the shape fills and shades from its tail to its head, and begins to breathe.
    if (filled > 0) {
      const breathe = t - (scene.step === 'start' ? scene.at : 0)
      dinoGround(g, r, place, 1, size.cols - 1)
      drawDino(
        r,
        place,
        breathe,
        { blink: dinoBlink(breathe) },
        { surface: filled, lines: filled >= 1 }
      )
      const edge = place.x + (filled * 1.1 - 0.05) * 100 * place.s
      for (let py = 0; py < r.h; py++) {
        for (let px = Math.max(0, Math.floor(edge * 2)); px < r.w; px++) {
          const i = py * r.w + px
          if (!r.edge[i]) r.v[i] = 0
        }
      }
    }
    const yours = collect(BODY, progress(steps[0], 0.05, 0.9), INK.plain)
    const theirs = collect(LIMBS, progress(steps[1], 0.1, 0.85), INK.plain)
    // AI: the agent's quick marks.
    const agent: { at: [number, number] | null } = { at: null }
    const quick = progress(steps[2], 0.1, 0.8)
    if (quick > 0 && filled < 1) {
      MARKS.forEach((mark, k) => {
        const p = progress(quick, k / MARKS.length, 1 / MARKS.length)
        if (p <= 0) return
        const path = cells(mark, place)
        polyline(r, p >= 1 ? path : subpath(path, 0, p), 0.22, 0.85, INK.plain)
        if (p < 1) agent.at = pointAlong(path, p)
      })
    }
    // Pens: yours rests by the head once the outline is done; the teammate's by the legs.
    const [restX, restY] = cells([97, 4], place)
    const bob = wave(t, DINO_BREATH) * 0.4
    if (filled < 1) {
      const you = yours ?? [restX + 1, restY + bob]
      penCursor(r, you[0], you[1], scale, INK.bright, 1 - filled)
      if (steps[1] > 0) {
        const [lx, ly] = cells([72, 66], place)
        const come = easeOut(progress(t, scene.step === 'team' ? scene.at : -9, 0.6))
        const pen = theirs ?? [lx + 2, ly - 1 + bob]
        penCursor(
          r,
          lerp(size.cols + 3, pen[0], come),
          pen[1],
          scale,
          INK.plain,
          steps[1] > 0 ? 1 - filled : 0
        )
      }
      if (agent.at) arrowCursor(r, agent.at[0] + 0.3, agent.at[1] + 0.2, scale, INK.accent)
    } else {
      const [ax, ay] = cells([102, 30], place)
      arrowCursor(r, ax + wave(t, DINO_BREATH * 1.6) * 1.2, ay, scale, INK.bright)
    }
    plot(g, r)
    if (anchors > 0.5)
      for (const [x, y, ink] of points) set(g, Math.floor(x), Math.floor(y), 'o', ink)
    if (filled >= 1) drawDinoEye(g, place, t, { blink: dinoBlink(t) })
    else if (progress(quick, 0, 0.15) >= 1) {
      const [ex, ey] = cells([DINO_EYE.x, DINO_EYE.y], place)
      set(g, Math.floor(ex), Math.floor(ey), 'o', INK.accent)
    }
    return g
  }
}
