import { LayerThumbnails, type LayerThumbnailHost } from '@open-pencil/core'

import type { AppEditorState } from '@/app/editor/session/types'

/** How long a thumbnail waits for the page to go idle before it is drawn anyway. */
const IDLE_TIMEOUT_MS = 2000
/** The idle time a first slice asks for, before slices have been timed. */
const FIRST_SLICE_MS = 8
/** The most idle time a browser offers at once is 50ms; a slice never asks for more. */
const LONGEST_IDLE_ASK_MS = 40
/** How much each timed slice moves the time slices ask for. */
const SLICE_WEIGHT = 0.25
/**
 * How long a slice keeps drawing after a thumbnail: only small ones are drawn after another, so a
 * slice stays near one thumbnail's time, about 6ms for a large one.
 */
const SLICE_BUDGET_MS = 1

/**
 * Forevector: the editor's layer thumbnails, drawn while the page is idle and only once a document
 * is shown. Drawn as soon as they were asked for, a large file's thumbnails filled its opening
 * with long frames and held it up by seconds.
 */
export function createLayerThumbnails(
  editor: LayerThumbnailHost,
  state: Pick<AppEditorState, 'preparation'>
): LayerThumbnails {
  // The overlay a document opens under; a font retried later opens nothing.
  const preparing = () => !!state.preparation && state.preparation.kind !== 'font-retry'
  const host: LayerThumbnailHost = {
    get graph() {
      return editor.graph
    },
    get renderer() {
      return editor.renderer
    },
    // A document being opened is waited out as an edit in progress is.
    isInteractiveEditing: () => preparing() || editor.isInteractiveEditing(),
    onEditorEvent: editor.onEditorEvent.bind(editor)
  }
  const whenIdle = idleSlices()
  return new LayerThumbnails(host, {
    budgetMs: SLICE_BUDGET_MS,
    delay: (callback, delayMs) => idleAfter(whenIdle, callback, delayMs),
    frame: whenIdle
  })
}

type Schedule = (callback: () => void) => () => void

/** Runs `callback` once `delayMs` has passed and the page is idle; returns what cancels it. */
function idleAfter(whenIdle: Schedule, callback: () => void, delayMs: number): () => void {
  let cancelIdle: (() => void) | undefined
  const id = setTimeout(() => {
    cancelIdle = whenIdle(callback)
  }, delayMs)
  return () => {
    clearTimeout(id)
    cancelIdle?.()
  }
}

/**
 * Runs each callback once the page is idle for as long as callbacks have taken, so drawing fits in
 * the time between frames rather than running into the next one; or before the next frame where
 * the browser never says it is idle.
 */
function idleSlices(): Schedule {
  let sliceMs = FIRST_SLICE_MS
  return (callback) => {
    if (typeof requestIdleCallback === 'function') {
      const giveUpAt = performance.now() + IDLE_TIMEOUT_MS
      const ask = () =>
        requestIdleCallback(run, { timeout: Math.max(1, giveUpAt - performance.now()) })
      // A moment too short for a slice is let pass; the wait for a long enough one keeps its end.
      function run(deadline: IdleDeadline) {
        if (
          !deadline.didTimeout &&
          deadline.timeRemaining() < Math.min(sliceMs, LONGEST_IDLE_ASK_MS)
        ) {
          id = ask()
          return
        }
        const start = performance.now()
        callback()
        sliceMs += (performance.now() - start - sliceMs) * SLICE_WEIGHT
      }
      let id = ask()
      return () => cancelIdleCallback(id)
    }
    const id = requestAnimationFrame(callback)
    return () => cancelAnimationFrame(id)
  }
}
