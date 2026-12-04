import { watch } from 'vue'

import type { PresenceChat, PresenceCursor } from '@open-pencil/core/canvas'

import type { EditorStore } from '@/app/editor/active-store'
import type { TrackedCursor } from '@/app/presence/motion/cursor'
import { animationsEnabled } from '@/app/shell/motion'

import { CHAT_HOLD_MS, type CursorChatWire } from './chat/state'
import { CURSOR_PHYSICS, resetLean, restingLean, stepLean, type Lean } from './physics'
import { approach, snapSpring, springAt, stepSpring, type Spring } from './spring'

/*
 * Forevector: people's and agents' cursors as the canvas draws them. Each one follows its owner on
 * a spring, leaning about its tip as it goes with its label trailing a little (`physics.ts`),
 * fades in when they arrive and out when they leave (or go to another page), folds a person's
 * name label away and dims after half a minute without moving (an agent's stays while it works),
 * and shows their cursor chat beside it, which a sent message keeps for a few seconds before it
 * fades. With reduced motion everything moves and fades at once, upright and in place. Frames
 * run only while something moves; at rest the loop stops.
 */

/** A cursor to show, with the chat its owner's presence carries. */
export type CursorTarget = TrackedCursor & { message?: CursorChatWire }

/** Without moving this long, a cursor folds its label away and dims. */
export const IDLE_MS = 30_000
/** How present an idle cursor stays. */
export const IDLE_OPACITY = 0.55
const FADE_IN_MS = 160
const FADE_OUT_MS = 220
const LABEL_MS = 260
const CHAT_IN_MS = 140
const CHAT_OUT_MS = 380
/** A jump this far on screen is drawn at once rather than followed. */
const SNAP_SCREEN_PX = 1600
const MAX_STEP_MS = 64
/** A frame, where there is no animation frame to wait for (tests, a hidden tab's timers). */
const FRAME_MS = 16

interface Track {
  target: CursorTarget
  spring: Spring
  lean: Lean
  opacity: number
  label: number
  leaving: boolean
  /** When its owner last moved it, selected, or chatted. */
  active: number
  chat: { text: string; typing: boolean; opacity: number; until: number } | null
}

interface Motion {
  tracks: Map<string, Track>
  frame: number | null
  timer: ReturnType<typeof setTimeout> | null
  last: number
}

const motions = new WeakMap<EditorStore, Motion>()

function motionOf(store: EditorStore): Motion {
  let motion = motions.get(store)
  if (!motion) {
    const created: Motion = { tracks: new Map(), frame: null, timer: null, last: 0 }
    motions.set(store, created)
    // View › Multiplayer cursors hides and shows them at once.
    watch(
      () => store.state.showRemoteCursors,
      () => {
        if (created.frame !== null) return
        created.last = performance.now()
        step(store, created, created.last)
      }
    )
    motion = created
  }
  return motion
}

function canAnimate(): boolean {
  return animationsEnabled.value && typeof requestAnimationFrame === 'function'
}

function sameSelection(a: readonly string[] | undefined, b: readonly string[] | undefined) {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every((id, index) => id === b[index])
}

/** The chat a track shows after its owner's presence says `message`, at `now`. */
function nextChat(track: Track, message: CursorChatWire | undefined, now: number): Track['chat'] {
  const current = track.chat
  if (!message) return current ? { ...current, until: Math.min(current.until, now) } : null
  const unchanged = current && current.text === message.text && current.typing === !message.sent
  if (unchanged) return current
  return {
    text: message.text,
    typing: !message.sent,
    opacity: current?.opacity ?? 0,
    // Timed on this device, so a sender's clock or a lost update never keeps it up.
    until: message.sent ? now + CHAT_HOLD_MS : Number.POSITIVE_INFINITY
  }
}

/** The cursor a track draws now; a settled one carries nothing the canvas would not assume. */
function drawn(track: Track): PresenceCursor {
  const { message: _message, ...cursor } = track.target
  const shown: PresenceCursor = {
    ...cursor,
    x: track.spring.position.x,
    y: track.spring.position.y
  }
  if (track.opacity < 1) shown.opacity = track.opacity
  if (track.label < 1) shown.label = track.label
  const { tilt, trailX, trailY } = track.lean
  if (tilt.value !== 0) shown.tilt = tilt.value
  if (trailX.value !== 0 || trailY.value !== 0) shown.trail = { x: trailX.value, y: trailY.value }
  if (track.chat && track.chat.opacity > 0) {
    const { text, typing, opacity } = track.chat
    shown.chat = { text, typing, opacity } satisfies PresenceChat
  }
  return shown
}

function onTimer(store: EditorStore, motion: Motion): void {
  motion.timer = setTimeout(() => {
    motion.timer = null
    step(store, motion, performance.now())
  }, FRAME_MS)
}

function schedule(store: EditorStore, motion: Motion): void {
  if (motion.frame !== null) return
  if (motion.timer !== null) {
    clearTimeout(motion.timer)
    motion.timer = null
  }
  if (typeof requestAnimationFrame !== 'function') {
    onTimer(store, motion)
    return
  }
  const call: { inline: boolean; ran: boolean } = { inline: true, ran: false }
  const frame = requestAnimationFrame(() => {
    call.ran = true
    motion.frame = null
    // A frame that runs at once, as a test's stand-in does, waits a frame instead of recursing.
    if (call.inline) onTimer(store, motion)
    else step(store, motion, performance.now())
  })
  call.inline = false
  if (!call.ran) motion.frame = frame
}

/** Wakes the cursors up at `at`, for an idle fold or a chat fading, unless a frame comes sooner. */
function wakeAt(store: EditorStore, motion: Motion, at: number, now: number): void {
  if (motion.frame !== null || !Number.isFinite(at)) return
  if (motion.timer !== null) clearTimeout(motion.timer)
  motion.timer = setTimeout(
    () => {
      motion.timer = null
      step(store, motion, performance.now())
    },
    Math.max(0, at - now)
  )
}

/** Moves a track's chat on by `ms`; whether it is still on its way, and when it next changes. */
function stepChat(track: Track, ms: number, now: number, animate: boolean) {
  const chat = track.chat
  if (!chat) return { moving: false, wake: Number.POSITIVE_INFINITY }
  const up = now < chat.until
  const target = up ? 1 : 0
  chat.opacity = approach(chat.opacity, target, ms, animate ? (up ? CHAT_IN_MS : CHAT_OUT_MS) : 0)
  if (!up && chat.opacity === 0) track.chat = null
  return {
    moving: chat.opacity !== target,
    wake: up ? chat.until : Number.POSITIVE_INFINITY
  }
}

/** Moves a track's pointer and its lean on by `ms`, at `zoom`; whether they are on their way. */
function stepPointer(track: Track, ms: number, zoom: number, animate: boolean): boolean {
  if (!animate) {
    snapSpring(track.spring, track.spring.target)
    resetLean(track.lean)
    return false
  }
  const moving = stepSpring(track.spring, ms)
  const { x, y } = track.spring.velocity
  const physics = CURSOR_PHYSICS[track.target.kind]
  const leaning = stepLean(track.lean, { x: x * zoom, y: y * zoom }, ms, physics)
  return moving || leaning
}

/** Moves one track on by `ms`; whether it is still on its way, and when it next changes. */
function stepTrack(track: Track, ms: number, now: number, zoom: number, animate: boolean) {
  const moving = stepPointer(track, ms, zoom, animate)
  const chatUp = !!track.chat && now < track.chat.until
  // An agent on the page is at work, still or not, so its name and task stay up.
  const idleAt = track.target.kind === 'agent' ? Number.POSITIVE_INFINITY : track.active + IDLE_MS
  const idle = !chatUp && now >= idleAt
  let opacityTarget = 1
  if (track.leaving) opacityTarget = 0
  else if (idle) opacityTarget = IDLE_OPACITY
  const fade = track.opacity < opacityTarget ? FADE_IN_MS : FADE_OUT_MS
  track.opacity = approach(track.opacity, opacityTarget, ms, animate ? fade : 0)
  const labelTarget = idle ? 0 : 1
  track.label = approach(track.label, labelTarget, ms, animate ? LABEL_MS : 0)
  const chat = stepChat(track, ms, now, animate)
  return {
    moving: moving || chat.moving || track.opacity !== opacityTarget || track.label !== labelTarget,
    wake: Math.min(chat.wake, idle || track.leaving ? Number.POSITIVE_INFINITY : idleAt)
  }
}

/** Advances every cursor to `now`, draws them, and asks for what comes next. */
function step(store: EditorStore, motion: Motion, now: number): void {
  const animate = canAnimate()
  // A frame's step, or a woken one's, at most a few frames long, so nothing leaps after a pause.
  const ms = motion.last ? Math.min(Math.max(now - motion.last, 0), MAX_STEP_MS) : 0
  motion.last = now
  let moving = false
  let wake = Number.POSITIVE_INFINITY
  for (const [id, track] of motion.tracks) {
    const next = stepTrack(track, ms, now, store.state.zoom, animate)
    moving ||= next.moving
    wake = Math.min(wake, next.wake)
    if (track.leaving && track.opacity === 0) motion.tracks.delete(id)
  }
  const show = store.state.showRemoteCursors
  store.state.presenceCursors = show ? [...motion.tracks.values()].map(drawn) : []
  store.requestRepaint()
  if (moving) schedule(store, motion)
  else wakeAt(store, motion, wake, now)
}

/**
 * Shows people's and agents' cursors at `targets`. Each one carries on from where it is drawn
 * now; a new one fades in where it is, and one no longer among them fades out where it was.
 */
export function showCursors(store: EditorStore, targets: readonly CursorTarget[]): void {
  const motion = motionOf(store)
  const now = performance.now()
  const animate = canAnimate()
  const ids = new Set(targets.map((cursor) => cursor.id))
  for (const [id, track] of motion.tracks) {
    if (!ids.has(id)) track.leaving = true
  }
  for (const target of targets) {
    const point = { x: target.x, y: target.y }
    const track = motion.tracks.get(target.id)
    if (!track || (track.leaving && track.opacity === 0)) {
      motion.tracks.set(target.id, {
        target,
        spring: springAt(point),
        lean: restingLean(),
        opacity: animate ? 0 : 1,
        label: animate ? 0 : 1,
        leaving: false,
        active: now,
        chat: target.message
          ? {
              text: target.message.text,
              typing: !target.message.sent,
              opacity: 0,
              until: target.message.sent ? now + CHAT_HOLD_MS : Number.POSITIVE_INFINITY
            }
          : null
      })
      continue
    }
    const moved = track.spring.target.x !== point.x || track.spring.target.y !== point.y
    const chat = nextChat(track, target.message, now)
    if (moved || !sameSelection(track.target.selection, target.selection) || chat !== track.chat)
      track.active = now
    track.leaving = false
    track.target = target
    track.chat = chat
    const distance = Math.hypot(
      point.x - track.spring.position.x,
      point.y - track.spring.position.y
    )
    if (!animate || distance * store.state.zoom > SNAP_SCREEN_PX) snapSpring(track.spring, point)
    else track.spring.target = point
  }
  if (motion.frame !== null) return
  // Nothing was moving, so this step starts the motion rather than catching up on the pause.
  motion.last = now
  step(store, motion, now)
}
