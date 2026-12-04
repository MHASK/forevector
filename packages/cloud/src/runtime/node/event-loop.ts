// Forevector: how late a thread's event loop runs, logged when it lags and kept for the internal
// metrics. A loop held by synchronous work fires every timer due meanwhile before it reads the
// sockets that answered, which is how a stall turns into PostgreSQL connect timeouts.
import { monitorEventLoopDelay } from 'node:perf_hooks'

import { logCloud, type CloudLogFields } from '#cloud/server/logging'

/** A window of the loop's delay, in milliseconds. */
export type EventLoopLag = { p50Ms: number; p99Ms: number; maxMs: number; windowMs: number }

/** How long each measured window lasts. */
export const EVENT_LOOP_WINDOW_MS = 10_000
/** A window whose longest delay reaches this is logged as a warning. */
export const EVENT_LOOP_WARNING_MS = 200

export type EventLoopWatchOptions = {
  /** What the log line names as its source, such as `server` or `relay-worker`. */
  source: string
  warningMs?: number
  windowMs?: number
  /** Where the warning goes; `logCloud` unless a test catches it. */
  log?: (message: string, fields: CloudLogFields) => void
  /** Told of every window, as the relay worker reports its own to the main thread. */
  onWindow?: (lag: EventLoopLag) => void
}

/** How often the histogram's timer ticks, in milliseconds. */
const RESOLUTION_MS = 10

const milliseconds = (nanoseconds: number) => Math.round(Math.max(0, nanoseconds) / 1e4) / 100

/** Measures the calling thread's event loop until stopped; the timer never keeps it alive. */
export function watchEventLoop(options: EventLoopWatchOptions) {
  const warningMs = options.warningMs ?? EVENT_LOOP_WARNING_MS
  const windowMs = options.windowMs ?? EVENT_LOOP_WINDOW_MS
  const log = options.log ?? ((message, fields) => logCloud('warn', message, fields))
  const histogram = monitorEventLoopDelay({ resolution: RESOLUTION_MS })
  histogram.enable()
  let last: EventLoopLag | null = null
  const timer = setInterval(() => {
    // An empty window, as in a thread that stalled for all of it, has no samples yet.
    if (histogram.count === 0) return
    // Node records each tick's whole interval, the timer's own included, and Bun only how late
    // it ran: the fastest tick, up to the interval, is the part that is not lag.
    const floor = Math.min(histogram.min, RESOLUTION_MS * 1e6)
    const lag = {
      p50Ms: milliseconds(histogram.percentile(50) - floor),
      p99Ms: milliseconds(histogram.percentile(99) - floor),
      maxMs: milliseconds(histogram.max - floor),
      windowMs
    }
    histogram.reset()
    last = lag
    options.onWindow?.(lag)
    if (lag.maxMs >= warningMs) {
      log('Event loop lagged', { source: options.source, ...lag })
    }
  }, windowMs)
  timer.unref()
  return {
    /** The last full window, or null before the first one ends. */
    last: () => last,
    stop() {
      clearInterval(timer)
      histogram.disable()
    }
  }
}
