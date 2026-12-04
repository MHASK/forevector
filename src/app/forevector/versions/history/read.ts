/**
 * Forevector: reading a history entry as a document: a team file's version from its server, a
 * merge or an agent run from the copy this device kept of it.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import { versionBytes } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { graphFromSnapshot } from '@/app/forevector/versions/engine/snapshot'
import { snapshotStore } from '@/app/forevector/versions/snapshots'
import { readFigBytes } from '@/app/tabs'

import type { DeviceEntry, HistoryEntry } from './entries'
import { runSnapshot } from './runs'

/** Whether this device can open `entry`: a server's version always, a kept copy where it is. */
export async function entryHeld(entry: HistoryEntry): Promise<boolean> {
  if (entry.kind === 'version') return true
  return (await snapshotStore().get(entry.key)) !== null
}

async function deviceGraph(document: EditorStore, entry: DeviceEntry, signal?: AbortSignal) {
  if (entry.kind === 'run') {
    const snapshot = await runSnapshot(entry.runId)
    if (!snapshot) throw new Error('This device did not keep this run')
    // Kept images are hashes; the document's images draw them.
    return graphFromSnapshot(snapshot, { images: document.graph.images })
  }
  const bytes = await snapshotStore().get(entry.key)
  if (!bytes) throw new Error('This device did not keep this merge')
  return readFigBytes(bytes, document.state.documentName, signal)
}

/** `entry` as a standalone document. */
export async function readEntryGraph(
  document: EditorStore,
  entry: HistoryEntry,
  signal?: AbortSignal
): Promise<SceneGraph> {
  if (entry.kind !== 'version') return deviceGraph(document, entry, signal)
  const bytes = await versionBytes(document, entry.version, signal)
  return readFigBytes(bytes, document.state.documentName, signal)
}
