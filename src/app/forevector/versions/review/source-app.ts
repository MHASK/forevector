/**
 * Forevector: the Review screen's source in the app (`source.ts`), over the branch lifecycle
 * (`versions/app`), this device's snapshots and the engine. The whole branch is compared as the
 * lifecycle compares it, three-way with main; "Since my last review" is two-way between the
 * snapshot of the round and the branch's document now.
 */
import type { DocumentKind, SceneGraph } from '@open-pencil/scene-graph'

import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { branches } from '@/app/forevector/versions/app'
import { appBranchDocuments } from '@/app/forevector/versions/app/documents'
import { canvasKitFrameRasterizer } from '@/app/forevector/versions/engine/render'
import { versionsEngine } from '@/app/forevector/versions/ports'
import { snapshotStore } from '@/app/forevector/versions/snapshots'
import type { Branch, SnapshotRef } from '@/app/forevector/versions/types'
import { getTabsSnapshot } from '@/app/tabs'

import { isWholeBranch, pointKey, roundOf, type ComparePoint } from './changes'
import type { ReviewSource } from './source'

const DESIGN: DocumentKind = 'design'
/** Snapshots never change, so a few read graphs are kept for flipping between ranges. */
const KEPT_GRAPHS = 4
const kept = new Map<string, Promise<SceneGraph>>()

async function snapshotGraph(ref: SnapshotRef, name: string): Promise<SceneGraph> {
  const known = kept.get(ref.key)
  if (known) return known
  const reading = (async () => {
    const bytes = await snapshotStore().get(ref.key)
    if (!bytes) throw new Error(`This device does not hold snapshot ${ref.key}`)
    return appBranchDocuments.readGraph({ bytes, name, kind: DESIGN })
  })()
  kept.set(ref.key, reading)
  reading.catch(() => kept.delete(ref.key))
  while (kept.size > KEPT_GRAPHS) {
    const oldest = kept.keys().next().value
    if (oldest === undefined) break
    kept.delete(oldest)
  }
  return reading
}

async function graphAt(branch: Branch, point: ComparePoint): Promise<SceneGraph> {
  if (point.kind === 'base') {
    if (!branch.base) throw new Error(`Branch ${branch.id} has no base yet`)
    return snapshotGraph(branch.base, branch.name)
  }
  if (point.kind === 'round') {
    const round = roundOf(branch, point)
    if (!round) throw new Error(`Branch ${branch.id} has no round ${pointKey(point)}`)
    return snapshotGraph(round.head, branch.name)
  }
  return appBranchDocuments.readGraph(await appBranchDocuments.branchBytes(branch))
}

/** A renderer to draw frames with: the tab in front's, else any tab's that has one. */
function anyRenderer() {
  const active = getActiveEditorStoreOrNull()
  if (active?.renderer) return active.renderer
  for (const tab of getTabsSnapshot()) if (tab.store.renderer) return tab.store.renderer
  return null
}

export const appReviewSource: ReviewSource = {
  async compare(branch, range) {
    if (isWholeBranch(range)) {
      const compared = await branches.compareBranch(branch.id)
      return { range, changes: compared.changes, before: compared.base, after: compared.branch }
    }
    const [before, after] = await Promise.all([
      graphAt(branch, range.from),
      graphAt(branch, range.to)
    ])
    const from = versionsEngine.snapshot(before)
    const changes = versionsEngine.diff(from, from, versionsEngine.snapshot(after))
    return { range, changes, before, after }
  },

  plan: (changes, pick) => versionsEngine.plan(changes, pick),

  merge: (branch, pick) => branches.mergeBranch(branch, pick),

  async requestReview(branch, note) {
    await branches.requestBranchReview(branch, { note })
  },

  openBranch: (branch) => branches.openBranch(branch),

  rasterizer: () => canvasKitFrameRasterizer(anyRenderer())
}
