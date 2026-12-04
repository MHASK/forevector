import type { CanvasKit } from '@open-pencil/canvaskit'

import { TextPreparationCache } from './cache'

/**
 * Forevector: the shaped text of every renderer on one CanvasKit, kept once. Those renderers
 * already share one font provider (`FontManager.acquireProvider`), and an editor draws with one
 * of them while it measures text, its ink and its fonts with another: each kept its own
 * paragraphs, so every text shown was shaped twice. The last renderer to release it clears it.
 */
const shared = new WeakMap<CanvasKit, { cache: TextPreparationCache; users: number }>()

/** The text preparation cache of the renderers on `ck`, made for the first of them. */
export function acquireTextPreparationCache(ck: CanvasKit): TextPreparationCache {
  const entry = shared.get(ck)
  if (entry) {
    entry.users++
    return entry.cache
  }
  const cache = new TextPreparationCache()
  shared.set(ck, { cache, users: 1 })
  return cache
}

/** Gives back `cache`, which a renderer on `ck` acquired; the last user's release clears it. */
export function releaseTextPreparationCache(ck: CanvasKit, cache: TextPreparationCache): void {
  const entry = shared.get(ck)
  if (entry?.cache !== cache) {
    cache.clear()
    return
  }
  if (--entry.users > 0) return
  shared.delete(ck)
  cache.clear()
}
