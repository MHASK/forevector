/**
 * When a protocol 2 room's saver bakes (`forevector/rooms/overlay.ts`): once the room has been
 * still for `BAKE_IDLE_MS`, or its edits have waited `BAKE_MAX_WAIT_MS`. A bake that fails is
 * tried again after a wait that doubles with each failure in a row, from `BAKE_RETRY_MS` up to
 * about `BAKE_RETRY_MAX_MS`, and the edits' wait starts over from the failure. A bake that failed
 * while the device was offline waits for the connection (`online`) instead.
 */

/** How long a room stays still before its saver bakes it. */
export const BAKE_IDLE_MS = 5_000
/** How long a room's edits wait for a bake at most while people keep editing. */
export const BAKE_MAX_WAIT_MS = 60_000
/** The wait before trying a failed bake again; it doubles with each failure in a row. */
export const BAKE_RETRY_MS = 2_000
/** The longest wait between failed bakes, before its jitter. */
export const BAKE_RETRY_MAX_MS = 60_000
/** How far a retry's wait strays either way, as a share of it, so savers do not retry in step. */
const RETRY_JITTER = 0.2

/** The time and timers a schedule runs on: the system's unless a test stands in. */
export interface BakeClock {
  now(): number
  setTimeout(run: () => void, ms: number): unknown
  clearTimeout(timer: unknown): void
  /** A number in [0, 1), for the retries' jitter. */
  random(): number
}

const systemClock: BakeClock = {
  now: () => Date.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
}

export interface BakeScheduleOptions {
  /** Bakes the room's edits; false, or a rejection, when it did not. */
  bake: () => Promise<boolean>
  /** Whether this tab is the room's saver. */
  isSaver: () => boolean
  /** Whether the room holds edits no bake has saved. */
  unsaved: () => boolean
  /** Whether the device is offline, so a bake that failed waits for `online`. */
  offline: () => boolean
  /** Where a bake's failure is reported. */
  report: (error: unknown) => void
  clock?: BakeClock
}

export function createBakeSchedule({
  bake,
  isSaver,
  unsaved,
  offline,
  report,
  clock = systemClock
}: BakeScheduleOptions) {
  let timer: unknown
  let firstUnsavedAt: number | undefined
  let running: Promise<boolean> | null = null
  let failures = 0
  /** Not before this time: the wait after the last failure. */
  let retryAt = 0
  let waitingForConnection = false
  let stopped = false

  /** Sets the next bake's time, or none while there is nothing to bake or one runs. */
  function schedule(): void {
    clock.clearTimeout(timer)
    timer = undefined
    if (stopped || !isSaver() || !unsaved()) {
      firstUnsavedAt = undefined
      return
    }
    if (running || waitingForConnection) return
    const now = clock.now()
    firstUnsavedAt ??= now
    const idle = Math.min(BAKE_IDLE_MS, firstUnsavedAt + BAKE_MAX_WAIT_MS - now)
    timer = clock.setTimeout(() => void upload(), Math.max(0, idle, retryAt - now))
  }

  function settle(baked: boolean): void {
    const now = clock.now()
    // Edits made while a bake ran wait from its end, as do those a failed bake left.
    firstUnsavedAt = unsaved() ? now : undefined
    if (baked) {
      failures = 0
      retryAt = 0
      return
    }
    if (offline()) {
      waitingForConnection = true
      return
    }
    failures++
    const wait = Math.min(BAKE_RETRY_MAX_MS, BAKE_RETRY_MS * 2 ** (failures - 1))
    retryAt = now + wait * (1 - RETRY_JITTER + 2 * RETRY_JITTER * clock.random())
  }

  /** Bakes now, as when another tab asks; joins a bake that is running. */
  function upload(): Promise<boolean> {
    clock.clearTimeout(timer)
    timer = undefined
    running ??= bake()
      .catch((error: unknown) => {
        report(error)
        return false
      })
      .then((baked) => {
        settle(baked)
        return baked
      })
      .finally(() => {
        running = null
        schedule()
      })
    return running
  }

  /**
   * The connection is back: a bake that waited for it goes ahead, at once when the edits have
   * waited their longest, and the failures before it count no more.
   */
  function online(): void {
    if (!waitingForConnection) return
    waitingForConnection = false
    failures = 0
    retryAt = 0
    schedule()
  }

  function stop(): void {
    stopped = true
    clock.clearTimeout(timer)
    timer = undefined
  }

  return { schedule, upload, online, stop }
}

export type BakeSchedule = ReturnType<typeof createBakeSchedule>
