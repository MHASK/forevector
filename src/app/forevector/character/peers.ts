import {
  easeOut,
  gridOf,
  INK,
  label,
  picture,
  progress,
  set,
  wave,
  type Frame,
  type Grid
} from './ascii'
import { curve, packet, pointAlong, subpath } from './paths'
import { plot, polyline, scratchRaster } from './raster'

/** Forevector: devices finding each other, as a picture about 3.2 times as wide as it is tall. */
export const PEERS_ASPECT = 3.2
/** At most this many peers are drawn; the words under the drawing count the rest. */
export const PEERS_DRAWN = 3
/** How long a line takes to reach a peer, in seconds. */
const REACH = 0.9
/** A packet's trip along a line, slower than a breath. */
const TRIP = 3.6

/** A peer as the drawing places it: its name, and when it was first seen on the frame's clock. */
export interface PeerMark {
  name: string
  /** Seconds, on the clock the frame is drawn with, when its line starts towards it. */
  since: number
  /** Gone quiet while others stay: its line dim and still, its dot open. */
  away?: boolean
}

export interface PeersScene {
  /** The word for you, drawn before your dot. */
  you: string
  /** The peers here, oldest first; only the first `PEERS_DRAWN` are drawn. */
  peers: readonly PeerMark[]
}

/** The rows peers sit on, as parts of the height, by how many there are. */
const SEATS: Record<number, number[]> = { 1: [0.5], 2: [0.27, 0.73], 3: [0.14, 0.5, 0.86] }

function clip(text: string, width: number): string {
  if (width <= 1) return ''
  return text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text
}

/**
 * You on the left and the peers here on the right: a line curves out to each as it arrives, and
 * once it is there packets travel each way along it, trailing light. A peer away keeps a dim,
 * still line and an open dot. With nobody here yet, a dashed line reaches out and back, looking.
 */
export function peersFrame(scene: PeersScene): Frame {
  const shown = scene.peers.slice(0, PEERS_DRAWN)
  const seats = SEATS[shown.length] ?? []
  return picture(PEERS_ASPECT, (t, size): Grid => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'peers')
    const middle = Math.round((size.rows - 1) / 2)
    const youText = clip(scene.you, 6)
    const youX = Math.ceil(youText.length * size.label) + 2
    const peerX = Math.round(size.cols * 0.62)
    const start = [youX + 1.2, middle + 0.5] as const
    if (shown.length === 0) {
      // Looking: a dashed line reaches out and back.
      const reach = (wave(t, TRIP, -0.25) + 1) / 2
      const end = youX + 2 + reach * (peerX - youX - 2)
      for (let x = youX + 2; x <= end; x += 2) set(g, x, middle, '╌', INK.dim)
      set(g, Math.round(end), middle, '·', INK.accent)
    }
    shown.forEach((peer, i) => {
      const y = seats[i] * (size.rows - 1) + 0.5
      const path = curve(
        [
          start[0],
          start[1],
          (start[0] + peerX) / 2,
          start[1],
          (start[0] + peerX) / 2,
          y,
          peerX - 1.2,
          y
        ],
        28
      )
      const drawn = easeOut(progress(t, peer.since, REACH))
      const ink = peer.away ? INK.dim : INK.plain
      polyline(r, drawn >= 1 ? path : subpath(path, 0, drawn), 0.22, 0.85, ink)
      if (drawn > 0 && drawn < 1) {
        const [hx, hy] = pointAlong(path, drawn)
        set(g, Math.floor(hx), Math.floor(hy), '•', INK.accent)
      }
      const here = drawn >= 1 && !peer.away
      set(g, peerX, Math.floor(y), here ? '●' : '○', here ? INK.accent : INK.dim)
      const room = Math.floor((size.cols - peerX - 2) / size.label)
      label(g, size, peerX + 2, Math.floor(y), clip(peer.name, room), here ? INK.plain : INK.dim)
      if (!here || t - peer.since < REACH + 0.5) return
      packet(r, path, ((t + i * 1.3) / TRIP) % 1)
      packet(r, path, 1 - (((t + i * 0.7) / (TRIP * 1.3)) % 1), -0.08)
    })
    plot(g, r, { region: { x: youX, y: 0, w: peerX - youX, h: size.rows } })
    set(g, youX, middle, '●', INK.bright)
    label(g, size, 0.5, middle, youText, INK.bright)
    return g
  })
}
