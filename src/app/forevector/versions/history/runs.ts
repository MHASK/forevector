/**
 * Forevector: a copy of the document as each Live agent run left it, kept on the device the run
 * worked on, so the version history can show the run's moment and bring a layer back from it. A
 * run's Live session (`agents/live/session.ts`) ends when the run does; its document is then kept
 * in the engine's form (JSON, images by hash) in the device's snapshot store. Never sent anywhere.
 */
import { watch } from 'vue'

import { liveSessionOf, type LiveSession } from '@/app/forevector/versions/agents/live/session'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import type { DocSnapshot } from '@/app/forevector/versions/engine/types'
import { snapshotStore } from '@/app/forevector/versions/snapshots'
import type { WorkStore } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'

/** Where the document as a run left it is kept on its device. */
export function runSnapshotKey(runId: string): string {
  return `run:${runId}:after`
}

/** Keeps the document `session`'s run worked on, as it is now. */
export async function keepRunSnapshot(session: Pick<LiveSession, 'runId' | 'editor'>) {
  const json = JSON.stringify(snapshotDocument(session.editor.graph))
  await snapshotStore().put(runSnapshotKey(session.runId), new TextEncoder().encode(json))
}

/**
 * Keeps each Live run's document once the run ends, for the runs the work store lists. Returns
 * what stops it.
 */
export function keepRunSnapshots(work: () => WorkStore = useWorkStore): () => void {
  const kept = new Set<string>()
  return watch(
    () =>
      [...work().snapshot.value.tasks.values()].flatMap((task) => {
        const run = task.run
        if (!run || kept.has(run.id)) return []
        const session = liveSessionOf(task.id)
        return session?.runId === run.id && !session.active ? [session] : []
      }),
    (ended) => {
      for (const session of ended) {
        kept.add(session.runId)
        keepRunSnapshot(session).catch((error: unknown) => {
          kept.delete(session.runId)
          console.warn('[Versions] Could not keep the document as the run left it', error)
        })
      }
    },
    { immediate: true }
  )
}

/** A kept document as the engine wrote it: a snapshot object with its records. */
export function isDocSnapshot(value: unknown): value is DocSnapshot {
  if (!value || typeof value !== 'object') return false
  return ['nodes', 'variables', 'collections', 'styles'].every((key) => {
    const field: unknown = Reflect.get(value, key)
    return typeof field === 'object' && field !== null
  })
}

/** The document as a run left it, when this device kept it. */
export async function runSnapshot(runId: string): Promise<DocSnapshot | null> {
  const bytes = await snapshotStore().get(runSnapshotKey(runId))
  if (!bytes) return null
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes))
  return isDocSnapshot(parsed) ? parsed : null
}
