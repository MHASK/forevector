import { mirrorPage, type MirrorContext, type MirrorNode } from '#gpu-renderer/scene/mirror'
import type { PageScene } from '#gpu-renderer/scene/page-scene'

// A check, for development, that the document's change events told the GPU scene of every change
// it draws: the page's build, edited in place, against the page walked afresh. A layer that
// differs changed without an event the scene follows, and would stay stale on screen.

export interface Mismatch {
  id: string
  /** What differs: 'layers' (added, removed or reordered), 'transform', 'size' or 'drawing'. */
  what: 'layers' | 'transform' | 'size' | 'drawing'
}

const EPSILON = 1e-3

function drawing(n: MirrorNode): string {
  const c = n.c
  return JSON.stringify([c.route, c.shape, c.clips, c.paints, c.strokes, c.radii, n.fontSize])
}

function differ(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > EPSILON) return true
  return false
}

/** The layers of `scene` that differ from its page walked now, up to `limit`. */
export function verifyScene(scene: PageScene, ctx: MirrorContext, limit = 20): Mismatch[] {
  const fresh = mirrorPage(scene.services.graph, scene.pageId, ctx).nodes
  const out: Mismatch[] = []
  const n = Math.min(fresh.length, scene.nodes.length)
  for (let i = 0; i < n && out.length < limit; i++) {
    const a = scene.nodes[i]
    const b = fresh[i]
    if (a.id !== b.id || a.parent !== b.parent) {
      out.push({ id: b.id, what: 'layers' })
      break
    }
    if (differ(a.world, b.world)) out.push({ id: a.id, what: 'transform' })
    else if (Math.abs(a.w - b.w) > EPSILON || Math.abs(a.h - b.h) > EPSILON)
      out.push({ id: a.id, what: 'size' })
    else if (drawing(a) !== drawing(b)) out.push({ id: a.id, what: 'drawing' })
  }
  if (out.length === 0 && fresh.length !== scene.nodes.length) {
    const extra = fresh[n] ?? scene.nodes[n]
    out.push({ id: extra.id, what: 'layers' })
  }
  return out
}
