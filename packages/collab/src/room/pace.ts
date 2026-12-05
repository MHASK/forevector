/**
 * When a room's live updates from other peers are applied. A burst of them, as a
 * peer's large edit or a script writing every frame sends, is applied a few milliseconds per
 * frame, each peer's queued updates together, and after the input the frame handles, so this
 * tab's own edits come first and the rest spreads over the frames that follow.
 */
export interface RemoteApplyPace {
  /** Runs `turn` later: in the next frame, or at once where nothing paces. */
  schedule(turn: () => void): void
  /** Whether this frame's share is used, so a turn should schedule its rest for the next. */
  shouldYield(): boolean
}

/** Applies every update as it arrives, as a room without a frame to keep does. */
export const IMMEDIATE_PACE: RemoteApplyPace = {
  schedule: (drain) => drain(),
  shouldYield: () => false
}

/** The most of a frame live remote updates take on the main thread. */
export const REMOTE_APPLY_BUDGET_MS = 3

interface InputScheduling {
  isInputPending?: () => boolean
}

/**
 * Runs turns in animation frames, all of them in one callback that takes `budgetMs` of the frame
 * at most, yielding early to input the browser has waiting. Turns run in the order scheduled; one
 * scheduled during the frame runs in it while the share lasts. A hidden page draws no frames, so
 * there turns run in the next task, without a limit. One pace serves every room of a tab, so
 * together they keep to the share.
 */
export function framePace(budgetMs = REMOTE_APPLY_BUDGET_MS): RemoteApplyPace {
  if (typeof requestAnimationFrame !== 'function' || typeof document === 'undefined') {
    return IMMEDIATE_PACE
  }
  const scheduling = (navigator as Navigator & { scheduling?: InputScheduling }).scheduling
  const turns: (() => void)[] = []
  let requested = false
  let frameStart = 0
  const spent = () =>
    !document.hidden &&
    (performance.now() - frameStart >= budgetMs || scheduling?.isInputPending?.() === true)
  function runFrame() {
    frameStart = performance.now()
    try {
      while (turns.length > 0 && !spent()) turns.shift()?.()
    } finally {
      requested = false
      if (turns.length > 0) request()
    }
  }
  function request() {
    if (requested) return
    requested = true
    if (document.hidden) setTimeout(runFrame, 0)
    else requestAnimationFrame(runFrame)
  }
  // A page hidden while turns wait for a frame draws none: they run in the next task instead.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && turns.length > 0) setTimeout(runFrame, 0)
  })
  return {
    schedule(turn) {
      turns.push(turn)
      request()
    },
    shouldYield: spent
  }
}
