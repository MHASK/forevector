/**
 * Forevector: once a person merged one direction of an exploration task, the others close
 * (`../directions.ts`), on the merger's device only, so they close once.
 */
import type { WorkStore } from '@/app/forevector/work/types'

import { parentsToSettle, settleDirections } from '../directions'

/** Closes the other directions of each exploration task one of `branches` was merged into. */
export async function settleMerged(store: WorkStore, branchIds: readonly string[]) {
  const snapshot = store.snapshot.value
  const mine = branchIds.filter((id) => snapshot.branches?.get(id)?.merged?.by === store.actor.user)
  for (const parent of parentsToSettle(snapshot, mine)) {
    await settleDirections(store, parent).catch((error: unknown) =>
      console.warn('[Agent run] Could not close the other directions', error)
    )
  }
}
