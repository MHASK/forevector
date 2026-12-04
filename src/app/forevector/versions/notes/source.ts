/**
 * Forevector: what the Review's branch-clash note reads of the file's other open branches. A
 * branch's latest round lists the pieces it changed (`Round.pieceIds`, kept on every device); when
 * the list was capped, or the round is older than the list, the round's snapshot and the branch's
 * base are read where this device holds them. Null pieces when neither is here.
 */
import { appBranchDocuments } from '@/app/forevector/versions/app/documents'
import { branchesOf, openBranchesOf } from '@/app/forevector/versions/model'
import type { OtherBranch } from '@/app/forevector/versions/notes'
import { versionsEngine } from '@/app/forevector/versions/ports'
import { ROUND_PIECES_MAX } from '@/app/forevector/versions/schema'
import { snapshotStore } from '@/app/forevector/versions/snapshots'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import { useWorkStore } from '@/app/forevector/work/use'

/** The pieces a round changed, from its snapshot and its branch's base when this device has both. */
async function roundPieces(other: Branch): Promise<string[] | null> {
  const round = other.rounds.at(-1)
  if (!round || !other.base) return null
  const store = snapshotStore()
  const [head, base] = await Promise.all([store.get(round.head.key), store.get(other.base.key)])
  if (!head || !base) return null
  const read = (bytes: Uint8Array) =>
    appBranchDocuments.readGraph({ bytes, name: other.name, kind: 'design' })
  const [headGraph, baseGraph] = await Promise.all([read(head), read(base)])
  const baseSnapshot = versionsEngine.snapshot(baseGraph)
  const changes = versionsEngine.diff(
    baseSnapshot,
    baseSnapshot,
    versionsEngine.snapshot(headGraph)
  )
  return changes.pieces.map((piece) => piece.id)
}

/** Another branch as the clash note reads it. */
export async function otherBranch(other: Branch): Promise<OtherBranch> {
  const author = other.author
  const who =
    author.kind === 'agent'
      ? { by: author.label, byAgent: true }
      : { by: other.createdBy, byAgent: false }
  const recorded = other.rounds.at(-1)?.pieceIds ?? null
  if (recorded && recorded.length < ROUND_PIECES_MAX) {
    return { id: other.id, name: other.name, ...who, pieceIds: recorded }
  }
  const fromSnapshot = await roundPieces(other).catch(() => null)
  return { id: other.id, name: other.name, ...who, pieceIds: fromSnapshot ?? recorded }
}

/** The other open branches of `branch`'s file, for `clashNotes`. */
export async function otherBranchesOf(branch: BranchId): Promise<OtherBranch[]> {
  const snapshot = useWorkStore().snapshot.value
  const own = branchesOf(snapshot).get(branch)
  if (!own) return []
  const siblings = openBranchesOf(snapshot, own.fileKey).filter((other) => other.id !== branch)
  return Promise.all(siblings.map(otherBranch))
}
