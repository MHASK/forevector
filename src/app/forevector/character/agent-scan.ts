import {
  box,
  gridOf,
  hash,
  INK,
  label,
  picture,
  put,
  set,
  type Grid,
  type Label,
  type Size
} from './ascii'
import { frameRect, line, plot, rect, SAMPLES_ACROSS, SAMPLES_DOWN, scratchRaster } from './raster'

/**
 * Forevector: the Agent scan, which stands in for a spinner while an agent works. A card resolves
 * line by line out of noise under a bright scan line, holds, dissolves, and the next one starts:
 * a pricing card, a profile card and a chart, a generic picture of something being drawn. The
 * caption naming the real step is the chat's own text under it.
 */
export const AGENT_SCAN_ASPECT = 1.95
/** The first card resolved, for reduced motion. */
export const AGENT_SCAN_STILL = 4.5

/** Seconds each card takes: it scans in from 0.3s to 2.6s and dissolves from 6.6s. */
const CYCLE = 7.5
const SCAN_FROM = 0.3
const SCAN_FOR = 2.3
const DISSOLVE_FROM = 6.6
const DISSOLVE_FOR = 0.7
const NOISE = '.:-=+*#%01xo'

interface Card {
  /** The card's cells, and its labels, at full resolution. */
  grid: Grid
  /** The rows it spans. */
  top: number
  bottom: number
}

/** Where the card sits: centred, most of the grid's width. */
function cardBox(size: Size) {
  const w = Math.min(size.cols - 2, Math.max(24, Math.round(size.cols * 0.7)))
  const h = Math.max(8, size.rows - 1)
  return { x: Math.floor((size.cols - w) / 2), y: 0, w, h }
}

/** Light falls on a ball from the upper left: for an avatar. */
function ball(g: Grid, cx: number, cy: number, radius: number): void {
  const r = scratchRaster(g.w, g.h, 'agent-ball')
  const left = Math.max(0, Math.floor((cx - radius - 1) * SAMPLES_ACROSS))
  const right = Math.min(r.w, Math.ceil((cx + radius + 1) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor((cy - radius / 2 - 1) * SAMPLES_DOWN))
  const bottom = Math.min(r.h, Math.ceil((cy + radius / 2 + 1) * SAMPLES_DOWN))
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const nx = ((px + 0.5) / SAMPLES_ACROSS - cx) / radius
      const ny = (((py + 0.5) / SAMPLES_DOWN - cy) * 2) / radius
      const d = nx * nx + ny * ny
      if (d >= 1) continue
      const nz = Math.sqrt(1 - d)
      const lit = Math.max(0, -0.5 * nx - 0.6 * ny + 0.62 * nz)
      r.v[py * r.w + px] = 0.06 + 0.5 * lit ** 1.4
    }
  }
  plot(g, r, {
    region: { x: cx - radius - 1, y: cy - radius / 2 - 1, w: radius * 2 + 3, h: radius + 3 }
  })
}

type CardDraw = (g: Grid, size: Size, x: number, y: number, w: number, h: number) => void

/** A button: a box with its word in the middle. */
function button(g: Grid, size: Size, x: number, y: number, w: number, word: string): void {
  box(g, x, y, w, 3)
  const span = word.length * size.label
  label(g, size, x + Math.max(1, (w - span) / 2), y + 1, word)
}

const pricing: CardDraw = (g, size, x, y, w, h) => {
  label(g, size, x + 2, y + 1.5, 'Pro', INK.bright)
  label(g, size, x + 2, y + 3, '$24 per month')
  put(g, x + 2, y + 4.5, '─'.repeat(Math.max(4, Math.floor(w / 2))), INK.dim)
  const features = ['Unlimited files', 'Live collaboration', 'Brand kit']
  features.forEach((feature, i) => {
    const row = y + 6 + i * 1.6
    set(g, x + 2, Math.round(row), '·', INK.accent)
    label(g, size, x + 4, row, feature)
  })
  if (h >= 13) button(g, size, x + 2, y + h - 4, w - 4, 'Start trial')
}

const profile: CardDraw = (g, size, x, y, w, h) => {
  const radius = Math.max(3, Math.min(6, Math.round(w / 8)))
  ball(g, x + 2 + radius, y + 1.5 + radius / 2, radius)
  const text = x + 4 + radius * 2
  label(g, size, text, y + 1.6, 'Ada Park', INK.bright)
  label(g, size, text, y + 3.1, 'Product designer', INK.dim)
  const rule = Math.round(y + radius + 3)
  put(g, x + 2, rule, '─'.repeat(w - 4), INK.dim)
  label(g, size, x + 2, rule + 1.6, 'Files 128   Teams 3')
  if (h >= 12) {
    const half = Math.floor((w - 5) / 2)
    button(g, size, x + 2, y + h - 4, half, 'Follow')
    button(g, size, x + 3 + half, y + h - 4, half, 'Message')
  }
}

const BARS = [0.24, 0.42, 0.5, 0.7, 0.82, 1]
const chart: CardDraw = (g, size, x, y, w, h) => {
  label(g, size, x + 2, y + 1.5, 'Weekly edits', INK.bright)
  const floor = y + h - 3
  const top = y + 3.5
  const span = w - 4
  const step = span / BARS.length
  const r = scratchRaster(g.w, g.h, 'agent-chart')
  BARS.forEach((bar, i) => {
    const bx = x + 2 + i * step + step * 0.2
    const bw = step * 0.55
    const by = floor - (floor - top) * bar
    rect(
      r,
      bx,
      by,
      bw,
      floor - by,
      i === BARS.length - 1 ? 0.5 : 0.3,
      i === BARS.length - 1 ? INK.accent : INK.plain
    )
    frameRect(r, bx, by, bw, floor - by, 0.2, 0.85, i === BARS.length - 1 ? INK.accent : INK.plain)
  })
  line(r, x + 2, floor + 0.15, x + w - 2, floor + 0.15, 0.2, 0.7, INK.dim)
  plot(g, r, { region: { x, y: y + 2, w, h: h - 2 } })
  'MTWTFS'.split('').forEach((day, i) => {
    set(g, Math.round(x + 2 + i * step + step * 0.45), floor + 1, day, INK.dim)
  })
}

const CARDS: readonly CardDraw[] = [pricing, profile, chart]
const cards = new Map<string, Card>()

function cardFor(index: number, size: Size): Card {
  const key = `${index}:${size.cols}x${size.rows}x${size.label}`
  const known = cards.get(key)
  if (known) return known
  const g = gridOf(size)
  const { x, y, w, h } = cardBox(size)
  box(g, x, y, w, h)
  CARDS[index](g, size, x, y, w, h)
  if (cards.size > 12) cards.clear()
  const made = { grid: g, top: y, bottom: y + h }
  cards.set(key, made)
  return made
}

const noise = (x: number, y: number, seed: number): number =>
  NOISE.charCodeAt(Math.floor(hash(x, y, seed) * NOISE.length))

export const agentScanFrame = picture(AGENT_SCAN_ASPECT, (t: number, size: Size): Grid => {
  const g = gridOf(size)
  const local = ((t % CYCLE) + CYCLE) % CYCLE
  const card = cardFor(Math.floor(t / CYCLE) % CARDS.length, size)
  const tick = Math.floor(t * 24)
  const rows = card.bottom - card.top
  const scanned = card.top + ((local - SCAN_FROM) / SCAN_FOR) * (rows + 1)
  const dissolved = (local - DISSOLVE_FROM) / DISSOLVE_FOR
  const { x: left, w } = cardBox(size)
  for (let y = card.top; y < card.bottom; y++) {
    if (y > scanned + 1) break
    for (let x = left; x < left + w; x++) {
      const at = y * g.w + x
      const c = card.grid.ch[at]
      const ink = card.grid.ink[at]
      if (local > DISSOLVE_FROM && hash(x, y, 3) < dissolved) continue
      const settles = SCAN_FROM + ((y - card.top) / rows) * SCAN_FOR + hash(x, y, 7) * 0.5
      if (y > scanned - 0.4) {
        // The scan line: noise in the accent where the card has ink, and a little around it.
        if (c !== 32 || hash(x, y, tick) < 0.3) set(g, x, y, noise(x, y, tick + 1), INK.accent)
      } else if (local < settles) {
        if (c !== 32 || hash(x, y, tick) < 0.1) set(g, x, y, noise(x, y, tick + 2), INK.dim)
      } else if (c !== 32) {
        g.ch[at] = c
        g.ink[at] = ink
      }
    }
  }
  // Labels show once the scan has passed them and settled, and go as the card dissolves.
  const labels: Label[] = []
  for (const item of card.grid.labels) {
    const settled = SCAN_FROM + ((item.y + 0.6 - card.top) / rows) * SCAN_FOR + 0.25
    if (local < settled || dissolved > hash(Math.round(item.x), Math.round(item.y), 5)) continue
    labels.push(item)
  }
  g.labels = labels
  return g
})
