/**
 * Forevector: the Changes tab's frame images, drawn when they are needed (plans: `diff.md`,
 * Performance): the frame being read first, then the next one in the tree while the reader looks,
 * each drawn once per state of its two sides (the engine's render cache). Nothing draws until the
 * page has a renderer to draw with.
 */
import { inject, shallowRef, watch, type InjectionKey, type Ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { createFrameRenderCache, renderFrameDiff } from '@/app/forevector/versions/engine/render'
import type { FrameDiffRender } from '@/app/forevector/versions/engine/types'

import type { ReviewComparison, ReviewSource } from './source'

const MAX_SCALE = 2
const KEPT_RENDERS = 24

function drawScale(): number {
  const ratio = typeof globalThis.devicePixelRatio === 'number' ? globalThis.devicePixelRatio : 1
  return Math.min(MAX_SCALE, Math.max(1, ratio))
}

export interface FrameRenders {
  /** Draws a frame's two sides and their changed regions; null without a renderer. */
  render(comparison: ReviewComparison, frameId: string): Promise<FrameDiffRender | null>
  /** Draws a frame ahead of time, after whatever is drawing now. */
  prefetch(comparison: ReviewComparison, frameId: string): void
}

export function createFrameRenders(source: Pick<ReviewSource, 'rasterizer'>): FrameRenders {
  const cache = createFrameRenderCache(KEPT_RENDERS)
  let queue: Promise<unknown> = Promise.resolve()

  function seedsOf(comparison: ReviewComparison, frameId: string): string[] {
    return comparison.changes.frames.find((frame) => frame.id === frameId)?.pieceIds ?? []
  }

  function render(comparison: ReviewComparison, frameId: string) {
    const rasterizer = source.rasterizer()
    if (!rasterizer) return Promise.resolve(null)
    // One drawing at a time: the renderer is shared with the editor's canvas.
    const run = queue.then(() =>
      renderFrameDiff(
        rasterizer,
        { before: comparison.before, after: comparison.after, frameId },
        { cache, scale: drawScale(), seedNodeIds: seedsOf(comparison, frameId) }
      )
    )
    queue = run.catch(() => undefined)
    return run
  }

  return {
    render,
    prefetch(comparison, frameId) {
      render(comparison, frameId).catch(() => undefined)
    }
  }
}

export const REVIEW_RENDERS: InjectionKey<FrameRenders> = Symbol('forevector-review-renders')

/** The frame renders the Review page provided. */
export function useFrameRenders(): FrameRenders {
  const renders = inject(REVIEW_RENDERS, null)
  if (!renders) throw new Error('The Review page provides its frame renders')
  return renders
}

/** A frame's render as the pane reads it, following the frame and the comparison. */
export function useFrameRender(
  renders: FrameRenders,
  comparison: Ref<ReviewComparison | null>,
  frameId: Ref<string | null>,
  next: Ref<string | null>
) {
  const value = shallowRef<FrameDiffRender | null>(null)
  const loading = shallowRef(false)
  const error = shallowRef<string | null>(null)
  /** True once a render was asked for and no renderer could draw it. */
  const unavailable = shallowRef(false)
  let token = 0

  watch(
    [comparison, frameId],
    async ([compared, id]) => {
      const mine = ++token
      value.value = null
      error.value = null
      unavailable.value = false
      if (!compared || !id) return
      loading.value = true
      try {
        const drawn = await renders.render(compared, id)
        if (mine !== token) return
        value.value = drawn
        unavailable.value = drawn === null
        const ahead = next.value
        if (drawn && ahead) renders.prefetch(compared, ahead)
      } catch (failure) {
        if (mine === token) error.value = errorMessage(failure)
      } finally {
        if (mine === token) loading.value = false
      }
    },
    { immediate: true }
  )

  return { value, loading, error, unavailable }
}
