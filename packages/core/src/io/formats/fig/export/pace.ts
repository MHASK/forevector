import type { SceneGraph } from '@onnich/scene-graph'

import type { RasterSlices } from '#core/io/formats/raster'

/**
 * How a write of the document's records shares the main thread. With the editor's
 * slices (`FigThumbnailOptions.slices`) it gives way between its steps once a slice is spent, so
 * a press that comes meanwhile is handled before the write goes on. A file holds the document
 * as one state of it: when the document changed while the write gave way, the write starts over,
 * and after `RESTARTS` starts it runs whole, as a write without slices always does.
 */
export interface ExportPace {
  /**
   * Gives way to the editor once the current slice is spent. Throws `WriteRestartError` when the
   * document changed since the write began.
   */
  check(): Promise<void>
  /**
   * The records are written: throws `WriteRestartError` when the document changed since the write
   * began, then stops watching it. What the write does after, such as drawing its thumbnail,
   * keeps to slices of its own.
   */
  seal(): void
}

/** A write that runs whole: it never gives way, so nothing changes the document under it. */
export const WHOLE_WRITE: ExportPace = {
  check: () => Promise.resolve(),
  seal: () => undefined
}

/** Starts over a sliced write takes when the document changes under it; then it runs whole. */
const RESTARTS = 2

/** The document changed while a sliced write gave way: the write starts over. */
class WriteRestartError extends Error {
  constructor() {
    super('The document changed while it was being written')
    this.name = 'WriteRestartError'
  }
}

/**
 * The pace of one sliced write of `graph`. Any change to a layer counts, from an edit, a
 * collaborator or a page loading, and so does a change of `slices.stamp`.
 */
function slicedPace(graph: SceneGraph, slices: RasterSlices) {
  const stamp = slices.stamp?.()
  let changed = false
  let sealed = false
  let sliceEndsAt = Number.NEGATIVE_INFINITY
  const note = () => {
    changed = true
  }
  const stop = graph.observeNodeChanges({ before: note, created: note })
  const verify = () => {
    if (changed || (slices.stamp && !Object.is(slices.stamp(), stamp)))
      throw new WriteRestartError()
  }
  const pace: ExportPace = {
    async check() {
      if (sealed || performance.now() < sliceEndsAt) return
      const ms = await slices.next()
      verify()
      sliceEndsAt = performance.now() + ms
    },
    seal() {
      if (sealed) return
      verify()
      sealed = true
      stop()
    }
  }
  return { pace, stop }
}

/**
 * Runs `write` over `slices` when there are any, starting it over while the document changes
 * under it (`ExportPace`); whole otherwise.
 */
export async function writeInSlices<T>(
  graph: SceneGraph,
  slices: RasterSlices | undefined,
  write: (pace: ExportPace) => Promise<T>
): Promise<T> {
  if (!slices) return write(WHOLE_WRITE)
  for (let attempt = 0; attempt < RESTARTS; attempt++) {
    const { pace, stop } = slicedPace(graph, slices)
    try {
      const written = await write(pace)
      // A write seals its records before it makes its file; one that did not is checked here.
      try {
        pace.seal()
      } catch (error) {
        if (written instanceof ReadableStream) await written.cancel()
        throw error
      }
      return written
    } catch (error) {
      if (!(error instanceof WriteRestartError)) throw error
    } finally {
      stop()
    }
  }
  return write(WHOLE_WRITE)
}
