/**
 * Forevector: main around each merge, kept on this device for the version history (plans:
 * `diff.md`, SIMPLIFIED FOR DESIGN, History). The lifecycle keeps main just before a merge
 * (`mergeBeforeSnapshotKey`) and as the merge left it (`mergedSnapshotKey`); for a merge it did not
 * keep, the first time this device sees a branch it saw open turn merged by its own person, it
 * reads main's bytes, which hold the merge. Kept in the device's snapshot store only, never sent
 * anywhere; a merge made on another device has its record and no snapshot here.
 */
import { watch } from 'vue'

import { appBranchDocuments } from '@/app/forevector/versions/app/documents'
import { branchesOf } from '@/app/forevector/versions/model'
import { mergedSnapshotKey, snapshotStore } from '@/app/forevector/versions/snapshots'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import type { WorkStore } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'

/** Keeps main's bytes for a merge, unless this device has them already. */
export async function keepMergeSnapshot(branch: Pick<Branch, 'id' | 'fileKey'>): Promise<boolean> {
  const store = snapshotStore()
  const key = mergedSnapshotKey(branch.id)
  if (await store.get(key)) return false
  const main = await appBranchDocuments.mainBytes(branch.fileKey)
  await store.put(key, main.bytes)
  return true
}

/**
 * Watches for merges this device's person makes while the app is open and keeps main as each one
 * left it. Returns what stops it.
 */
export function keepMergeSnapshots(work: () => WorkStore = useWorkStore): () => void {
  const seenOpen = new Set<BranchId>()
  const kept = new Set<BranchId>()
  return watch(
    () => branchesOf(work().snapshot.value),
    (branches) => {
      const me = work().actor.user
      for (const branch of branches.values()) {
        if (branch.state === 'open') seenOpen.add(branch.id)
        if (branch.state !== 'merged' || !seenOpen.has(branch.id) || kept.has(branch.id)) continue
        if (branch.merged?.by !== me) continue
        kept.add(branch.id)
        keepMergeSnapshot(branch).catch((error: unknown) => {
          kept.delete(branch.id)
          console.warn('[Versions] Could not keep main as the merge left it', error)
        })
      }
    },
    { immediate: true }
  )
}
