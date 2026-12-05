import type { Editor } from '@onnich/core'
import { IS_BROWSER } from '@onnich/core/constants'
import type { RasterSlices } from '@onnich/core/io/formats/raster'

/** How long input must have stopped before a cover draws: a gesture over, a pause in typing. */
const QUIET_AFTER_INPUT_MS = 600
/**
 * How long a cover waits for input to stop before it draws anyway, between frames, as typing
 * goes on; never while a press, a live edit, or a pan or zoom lasts.
 */
const LONGEST_WAIT_MS = 4000
/** The longest slice, well inside a frame, so the next frame is not held up. */
const SLICE_MS = 5
/** A hidden page draws no frames, so its slices are longer. */
const HIDDEN_SLICE_MS = 50
/** How often a cover held up by a press or a gesture looks again. */
const HELD_RECHECK_MS = 100
/**
 * A drawing given a slice this recently is under way, and goes on between frames as typing does;
 * only a press, a live edit, or a pan or zoom holds it.
 */
const UNDER_WAY_MS = 250

interface InputWatch {
  lastAt: number
  pressed: boolean
}

let input: InputWatch | null = null

/** The page's pointer and keyboard input, watched from the first cover on. */
function watchInput(): InputWatch {
  if (input) return input
  const watch: InputWatch = { lastAt: Number.NEGATIVE_INFINITY, pressed: false }
  input = watch
  const options = { capture: true, passive: true }
  const noted = () => {
    watch.lastAt = performance.now()
  }
  const buttons = (event: PointerEvent) => {
    watch.pressed = event.buttons !== 0
    noted()
  }
  window.addEventListener('pointerdown', buttons, options)
  window.addEventListener('pointerup', buttons, options)
  window.addEventListener(
    'pointercancel',
    () => {
      watch.pressed = false
      noted()
    },
    options
  )
  window.addEventListener('keydown', noted, options)
  window.addEventListener('wheel', noted, options)
  // A press that ends outside the window never reports its end here.
  window.addEventListener('blur', () => (watch.pressed = false), options)
  return watch
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * The moment after the next frame, with the milliseconds it leaves: what the browser says is idle
 * where it says so, or a slice right after the frame where it never does, as in WebKit.
 */
function afterFrame(): Promise<number> {
  if (document.visibilityState === 'hidden') return wait(0).then(() => HIDDEN_SLICE_MS)
  if (typeof requestIdleCallback === 'function') {
    return new Promise((resolve) => {
      requestIdleCallback((deadline) => resolve(deadline.timeRemaining()), { timeout: 500 })
    })
  }
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(() => resolve(SLICE_MS), 0))
  })
}

/**
 * Slices of the main thread for drawing `editor`'s covers and thumbnails over
 * (`renderCoverInParts`): none while a press, a live edit, or a pan or zoom lasts, nor until input
 * has stopped for a moment, and each short enough to leave the next frame its time. A drawing
 * starts over as the document changes under it.
 */
export function coverSlices(editor: Pick<Editor, 'isInteractiveEditing' | 'state'>): RasterSlices {
  const stamp = () => editor.state.sceneVersion
  if (!IS_BROWSER || typeof requestAnimationFrame !== 'function') {
    return { next: () => Promise.resolve(Number.POSITIVE_INFINITY), stamp }
  }
  const watch = watchInput()
  const held = () =>
    watch.pressed || editor.isInteractiveEditing() || editor.state.navigation.phase !== 'idle'
  let givenAt = Number.NEGATIVE_INFINITY
  return {
    async next() {
      const askedAt = performance.now()
      for (;;) {
        const idleMs = await afterFrame()
        const now = performance.now()
        if (held()) {
          await wait(HELD_RECHECK_MS)
          continue
        }
        const quietFor = now - watch.lastAt
        if (
          quietFor >= QUIET_AFTER_INPUT_MS ||
          now - givenAt < UNDER_WAY_MS ||
          now - askedAt >= LONGEST_WAIT_MS
        ) {
          givenAt = performance.now()
          return Math.max(
            1,
            Math.min(idleMs, document.visibilityState === 'hidden' ? HIDDEN_SLICE_MS : SLICE_MS)
          )
        }
        await wait(QUIET_AFTER_INPUT_MS - quietFor)
      }
    },
    stamp
  }
}
