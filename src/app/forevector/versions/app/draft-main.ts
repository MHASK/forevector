/**
 * Forevector: a draft's main, which is the draft's recovery copy (`documents.ts`). A draft writes
 * that copy only once it changed, so one branched before it was ever edited had none: its branch
 * could not be compared with main ("Couldn't compare the branch"), merged, or main opened again.
 *
 * - Branching keeps main as it is at the branch point as the draft's copy when it has none
 *   (`keepDraftMain`), so Drafts lists main beside its branch, as the auto-branch already does.
 * - A branch made before that finds main again from its base (`draftMainCopy`): main as it was
 *   when it branched, which a draft with no copy still is, since a draft that changed keeps one.
 *   The copy is written back then, so main opens and takes a merge as any draft does.
 */
import type { RecoverySnapshot, RecoveryStore } from '@/app/document/recovery/types'

import type { DocumentBytes } from '../lifecycle'
import type { SnapshotStore } from '../snapshots'
import type { Branch } from '../types'

const RECOVERY_PREFIX = 'recovery:'

/** A draft's recovery copy id from its file key, `recovery:<id>`, or null for another key. */
export function draftRecoveryId(fileKey: string): string | null {
  return fileKey.startsWith(RECOVERY_PREFIX) ? fileKey.slice(RECOVERY_PREFIX.length) : null
}

export interface DraftMainDeps {
  readonly recovery: Pick<RecoveryStore, 'read' | 'write'>
  readonly snapshots: Pick<SnapshotStore, 'get'>
  /** The branches this device knows, of any file. */
  readonly branches: () => Iterable<Branch>
  /** The app session that writes a copy (`recoverySessionId`). */
  readonly sessionId: string
}

/** Keeps `main`, a draft as it is where a branch is made from it, as its copy when it has none. */
export async function keepDraftMain(
  deps: DraftMainDeps,
  fileKey: string,
  main: DocumentBytes
): Promise<void> {
  const id = draftRecoveryId(fileKey)
  if (!id || (await deps.recovery.read(id))) return
  await deps.recovery.write({
    id,
    sessionId: deps.sessionId,
    documentName: main.name,
    figBytes: main.bytes
  })
}

/**
 * A draft main's copy: its recovery copy, else main put back from the base of the oldest branch
 * made from it that this device holds; null for another key, or with neither on this device.
 */
export async function draftMainCopy(
  deps: DraftMainDeps,
  fileKey: string,
  name: string
): Promise<RecoverySnapshot | null> {
  const id = draftRecoveryId(fileKey)
  if (!id) return null
  const kept = await deps.recovery.read(id)
  if (kept) return kept
  const made = [...deps.branches()]
    .filter((branch) => branch.fileKey === fileKey)
    .toSorted((a, b) => a.createdAt - b.createdAt)
  for (const branch of made) {
    const bytes = branch.base ? await deps.snapshots.get(branch.base.key) : null
    if (!bytes) continue
    await deps.recovery.write({
      id,
      sessionId: deps.sessionId,
      documentName: name,
      figBytes: bytes
    })
    return deps.recovery.read(id)
  }
  return null
}
