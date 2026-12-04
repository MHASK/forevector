/**
 * Forevector: the conflicts Note above the Review screen's conversation (plans: `diff.md`,
 * Simplified for design): the layers main changed too, each resolved inline as Keep main or Keep
 * this, held on this device until the merge takes them. The ripple and clash Notes are
 * `versions/notes`.
 */
import type {
  ChangeSet,
  ConflictChoice,
  MergeResolutions,
  Piece
} from '@/app/forevector/versions/engine/types'

/** The layers in conflict with main, in the change set's order. */
export function conflictPieces(changes: Pick<ChangeSet, 'pieces'>): Piece[] {
  return changes.pieces.filter((piece) => piece.conflict !== 'none')
}

/** How a conflicting layer was resolved here: its own whole-piece choice, if one was made. */
export function resolutionOf(
  resolutions: MergeResolutions,
  pieceId: string
): ConflictChoice | null {
  const choice = resolutions[pieceId]
  return typeof choice === 'string' ? choice : null
}

/** Resolutions with a layer resolved to one side for the whole piece. */
export function withResolution(
  resolutions: MergeResolutions,
  pieceId: string,
  choice: ConflictChoice
): MergeResolutions {
  return { ...resolutions, [pieceId]: choice }
}

/** How many conflicting layers have no choice yet. */
export function unresolvedCount(pieces: readonly Piece[], resolutions: MergeResolutions): number {
  return pieces.filter((piece) => resolutionOf(resolutions, piece.id) === null).length
}
