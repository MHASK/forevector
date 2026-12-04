import type {
  PrototypeOverlaySettings,
  PrototypeTransition,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { easingPosition, easingSeconds } from '@open-pencil/scene-graph/variables'

/**
 * Forevector: a prototype being played: the frame on show, the frames before it for Back, the
 * overlays open over it, how far each scrolling frame has scrolled, the variants instances show,
 * and what is moving. Every change is a new state; times are seconds on the caller's clock, so a
 * test plays the same prototype at chosen moments.
 */

export interface PlayerOverlay {
  frameId: string
  /** Where its corner sits, from the screen's corner, in frame units. */
  at: Vector
  settings: PrototypeOverlaySettings
}

/** A frame or overlay coming or going, and how. */
export interface PlayerMove {
  kind: 'navigate' | 'overlay-in' | 'overlay-out'
  from: string | null
  to: string | null
  transition: PrototypeTransition
  start: number
  /** Played backwards, as Back plays the move that came. */
  reverse: boolean
  /** The overlay going, which the state no longer holds. */
  leaving?: PlayerOverlay
}

/** A scroll on its way, as Scroll to animates one. */
export interface ScrollMove {
  containerId: string
  from: Vector
  to: Vector
  transition: PrototypeTransition
  start: number
}

export interface PlayerVisit {
  frameId: string
  /** How the next frame came, which Back plays backwards. */
  transition: PrototypeTransition | null
  scroll: ReadonlyMap<string, Vector>
}

export interface PlayerState {
  pageId: string
  /** The frame the flow starts from, where Restart goes. */
  startId: string
  frameId: string
  history: readonly PlayerVisit[]
  overlays: readonly PlayerOverlay[]
  /** How far each scrolling frame is scrolled, right and down, by its ID. */
  scroll: ReadonlyMap<string, Vector>
  /** The variant each changed instance shows, by the instance's ID. */
  variants: ReadonlyMap<string, string>
  move: PlayerMove | null
  scrollMove: ScrollMove | null
}

export function startPlayer(pageId: string, startId: string): PlayerState {
  return {
    pageId,
    startId,
    frameId: startId,
    history: [],
    overlays: [],
    scroll: new Map(),
    variants: new Map(),
    move: null,
    scrollMove: null
  }
}

/** How far a transition started at `start` has eased at `now`, and whether it is over. */
export function progress(
  transition: PrototypeTransition,
  start: number,
  now: number
): { position: number; done: boolean } {
  const seconds = now - start
  const total = easingSeconds(transition.easing, transition.duration)
  if (seconds >= total) return { position: 1, done: true }
  return { position: easingPosition(transition.easing, seconds, transition.duration), done: false }
}

/** The state with finished moves let go of. */
export function settle(state: PlayerState, now: number): PlayerState {
  let next = state
  if (state.move && progress(state.move.transition, state.move.start, now).done)
    next = { ...next, move: null }
  if (state.scrollMove && progress(state.scrollMove.transition, state.scrollMove.start, now).done)
    next = {
      ...next,
      scroll: new Map(next.scroll).set(state.scrollMove.containerId, state.scrollMove.to),
      scrollMove: null
    }
  return next
}

/** Whether something is moving, so the player draws every frame. */
export function moving(state: PlayerState): boolean {
  return state.move !== null || state.scrollMove !== null
}

/** Goes to `frameId`, keeping the frame left for Back. */
export function navigate(
  state: PlayerState,
  frameId: string,
  transition: PrototypeTransition | null,
  now: number,
  preserveScroll = false
): PlayerState {
  if (frameId === state.frameId && state.overlays.length === 0) return state
  const scroll = new Map(state.scroll)
  if (!preserveScroll) scroll.delete(frameId)
  else {
    const kept = state.scroll.get(state.frameId)
    if (kept) scroll.set(frameId, kept)
  }
  return {
    ...state,
    frameId,
    history: [...state.history, { frameId: state.frameId, transition, scroll: state.scroll }],
    overlays: [],
    scroll,
    move: transition
      ? {
          kind: 'navigate',
          from: state.frameId,
          to: frameId,
          transition,
          start: now,
          reverse: false
        }
      : null,
    scrollMove: null
  }
}

/** Closes the top overlay, or goes back to the frame before, playing how it came backwards. */
export function back(state: PlayerState, now: number): PlayerState {
  if (state.overlays.length > 0) return closeOverlay(state, null, now)
  const previous = state.history.at(-1)
  if (!previous) return state
  return {
    ...state,
    frameId: previous.frameId,
    history: state.history.slice(0, -1),
    scroll: new Map(previous.scroll),
    move: previous.transition
      ? {
          kind: 'navigate',
          from: state.frameId,
          to: previous.frameId,
          transition: previous.transition,
          start: now,
          reverse: true
        }
      : null,
    scrollMove: null
  }
}

/** Starts the flow again from its first frame. */
export function restart(state: PlayerState): PlayerState {
  return startPlayer(state.pageId, state.startId)
}

/** Shows `frameId` at once, as the arrow keys step through the page's frames. */
export function jumpTo(state: PlayerState, frameId: string): PlayerState {
  return {
    ...state,
    frameId,
    history: [...state.history, { frameId: state.frameId, transition: null, scroll: state.scroll }],
    overlays: [],
    move: null,
    scrollMove: null
  }
}

const DEFAULT_OVERLAY: PrototypeOverlaySettings = {
  position: 'CENTER',
  closeOnClickOutside: false,
  background: null
}

/**
 * Where an overlay of `size` opens on a screen of `screen`, in frame units from the screen's
 * corner: at one of its placements, or for Manual, at `offset` from the corner of the layer that
 * opened it, `source`.
 */
export function overlayPlace(
  settings: PrototypeOverlaySettings,
  size: Vector,
  screen: Vector,
  source: Vector | null,
  offset: Vector | null
): Vector {
  const left = 0
  const center = (screen.x - size.x) / 2
  const right = screen.x - size.x
  const top = 0
  const middle = (screen.y - size.y) / 2
  const bottom = screen.y - size.y
  switch (settings.position) {
    case 'TOP_LEFT':
      return { x: left, y: top }
    case 'TOP_CENTER':
      return { x: center, y: top }
    case 'TOP_RIGHT':
      return { x: right, y: top }
    case 'BOTTOM_LEFT':
      return { x: left, y: bottom }
    case 'BOTTOM_CENTER':
      return { x: center, y: bottom }
    case 'BOTTOM_RIGHT':
      return { x: right, y: bottom }
    case 'MANUAL':
      return {
        x: (source?.x ?? 0) + (offset?.x ?? 0),
        y: (source?.y ?? 0) + (offset?.y ?? 0)
      }
    default:
      return { x: center, y: middle }
  }
}

/** Opens `frame` over the screen; `at` is where, from `overlayPlace`. */
export function openOverlay(
  state: PlayerState,
  frame: SceneNode,
  at: Vector,
  transition: PrototypeTransition | null,
  now: number
): PlayerState {
  const overlay: PlayerOverlay = {
    frameId: frame.id,
    at,
    settings: frame.overlaySettings ?? DEFAULT_OVERLAY
  }
  return {
    ...state,
    overlays: [...state.overlays.filter((open) => open.frameId !== frame.id), overlay],
    move: transition
      ? { kind: 'overlay-in', from: null, to: frame.id, transition, start: now, reverse: false }
      : null
  }
}

/** Puts `frame` in the top overlay's place; with none open, the frame on show is swapped. */
export function swapOverlay(
  state: PlayerState,
  frame: SceneNode,
  transition: PrototypeTransition | null,
  now: number
): PlayerState {
  const top = state.overlays.at(-1)
  if (!top) {
    // Swapping a frame, which Back does not return to.
    const swapped = navigate(state, frame.id, transition, now)
    return { ...swapped, history: state.history }
  }
  return {
    ...state,
    overlays: [...state.overlays.slice(0, -1), { ...top, frameId: frame.id }],
    move: transition
      ? {
          kind: 'overlay-in',
          from: top.frameId,
          to: frame.id,
          transition,
          start: now,
          reverse: false
        }
      : null
  }
}

/** Closes the overlay `frameId`, or the top one. */
export function closeOverlay(
  state: PlayerState,
  frameId: string | null,
  now: number,
  transition: PrototypeTransition | null = null
): PlayerState {
  const closing = frameId
    ? state.overlays.find((overlay) => overlay.frameId === frameId)
    : state.overlays.at(-1)
  if (!closing) return state
  return {
    ...state,
    overlays: state.overlays.filter((overlay) => overlay !== closing),
    move: transition
      ? {
          kind: 'overlay-out',
          from: closing.frameId,
          to: null,
          transition,
          start: now,
          reverse: true,
          leaving: closing
        }
      : null
  }
}

/** Scrolls `containerId` to `to`, animated by `transition` unless it is Instant. */
export function scrollTo(
  state: PlayerState,
  containerId: string,
  to: Vector,
  transition: PrototypeTransition | null,
  now: number
): PlayerState {
  const from = scrollOf(state, containerId, now)
  if (!transition)
    return { ...state, scroll: new Map(state.scroll).set(containerId, to), scrollMove: null }
  return { ...state, scrollMove: { containerId, from, to, transition, start: now } }
}

/** Scrolls `containerId` by `delta`, kept within `max`, at once, as the wheel does. */
export function scrollBy(
  state: PlayerState,
  containerId: string,
  delta: Vector,
  max: Vector,
  now: number
): PlayerState {
  const from = scrollOf(state, containerId, now)
  const to = {
    x: Math.min(max.x, Math.max(0, from.x + delta.x)),
    y: Math.min(max.y, Math.max(0, from.y + delta.y))
  }
  if (to.x === from.x && to.y === from.y) return state
  return { ...state, scroll: new Map(state.scroll).set(containerId, to), scrollMove: null }
}

/** How far a frame is scrolled at `now`, a Scroll to on its way included. */
export function scrollOf(state: PlayerState, containerId: string, now: number): Vector {
  const move = state.scrollMove
  if (move?.containerId === containerId) {
    const { position } = progress(move.transition, move.start, now)
    return {
      x: move.from.x + (move.to.x - move.from.x) * position,
      y: move.from.y + (move.to.y - move.from.y) * position
    }
  }
  return state.scroll.get(containerId) ?? { x: 0, y: 0 }
}

/** Shows `variantId` in place of instance `instanceId`, as Change to does. */
export function changeTo(state: PlayerState, instanceId: string, variantId: string): PlayerState {
  return { ...state, variants: new Map(state.variants).set(instanceId, variantId) }
}

/** The frame a prototype starts from: the flow's, else the selection's frame, else the first. */
export function startFrame(
  graph: SceneGraph,
  frames: readonly string[],
  preferred: string | null
): string | null {
  if (preferred && graph.getNode(preferred)) return preferred
  return frames[0] ?? null
}
