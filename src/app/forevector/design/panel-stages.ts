import { onActivated, onBeforeUnmount, shallowRef, type Ref } from 'vue'

import { useRetainedActivity } from '@onnich/vue/lifecycle/retention'

/**
 * The properties panel's sections built one at a time, after the frame that shows the
 * selection. Built together, the first selection's panel took one task of 30 ms (80 in a dev
 * build), which a press dragged straight on felt as a stall; one section a slice keeps each task
 * short. A section built once stays built with its retained panel, so this is the first time only.
 */

/** Where a browser cannot say when it is idle, the time a frame gives sections after it. */
const FRAME_SLICE_MS = 4
/** The longest a section waits for an idle moment before it is built anyway. */
const IDLE_TIMEOUT_MS = 100

interface Stage {
  show: () => void
  /** Whether it is built now; a stage in a panel put away waits for the panel to come back. */
  wanted: () => boolean
}

/** Calls `run` with a moment to build in, and when that moment's time is up. */
export type SliceScheduler = (run: (timeUp: () => boolean) => void) => void

export interface StageScheduler {
  /** A moment to build in, such as the browser's next idle time. */
  slice: SliceScheduler
  /** Runs `next` in a task of its own, once the one running now and its building are done. */
  nextTask: (next: () => void) => void
}

function nextTask(next: () => void): void {
  const channel = new MessageChannel()
  channel.port1.onmessage = () => {
    channel.port1.close()
    next()
  }
  channel.port2.postMessage(null)
}

/** The browser's idle time, or where it cannot say when it is idle, the time after a frame. */
export const browserStages: StageScheduler = {
  slice(run) {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback((deadline) => run(() => deadline.timeRemaining() <= 0), {
        timeout: IDLE_TIMEOUT_MS
      })
      return
    }
    // A message posted from a frame callback is handled once the frame is shown.
    requestAnimationFrame(() =>
      nextTask(() => {
        const end = performance.now() + FRAME_SLICE_MS
        run(() => performance.now() >= end)
      })
    )
  },
  nextTask
}

export class PanelStages {
  private readonly pending: Stage[] = []
  private scheduled = false

  constructor(private readonly scheduler: StageScheduler = browserStages) {}

  /** Builds `stage` in a later slice, after the stages before it; returns what cancels it. */
  enqueue(stage: Stage): () => void {
    this.pending.push(stage)
    this.wake()
    return () => {
      const index = this.pending.indexOf(stage)
      if (index !== -1) this.pending.splice(index, 1)
    }
  }

  /** A stage that waited may be wanted now. */
  wake(): void {
    if (this.scheduled || !this.pending.some((stage) => stage.wanted())) return
    this.scheduled = true
    this.scheduler.slice((timeUp) => this.build(timeUp))
  }

  /**
   * Shows the first wanted stage. Vue builds it once this task's script is done, so the next
   * stage waits for a task of its own, and for the next slice once this one's time is up.
   */
  private build(timeUp: () => boolean): void {
    const index = this.pending.findIndex((stage) => stage.wanted())
    if (index === -1) {
      this.scheduled = false
      return
    }
    const [stage] = this.pending.splice(index, 1)
    stage.show()
    this.scheduler.nextTask(() => {
      if (!timeUp()) {
        this.build(timeUp)
        return
      }
      this.scheduled = false
      this.wake()
    })
  }
}

const panelStages = new PanelStages()

/**
 * Whether the calling section is built yet: false until its slice comes, true from then on.
 * Sections ask in the order they are set up, which is the panel's order, top first.
 */
export function usePanelStage(stages: PanelStages = panelStages): Readonly<Ref<boolean>> {
  const shown = shallowRef(false)
  const active = useRetainedActivity()
  const cancel = stages.enqueue({
    show: () => {
      shown.value = true
    },
    wanted: () => active?.value ?? true
  })
  onActivated(() => stages.wake())
  onBeforeUnmount(cancel)
  return shown
}
