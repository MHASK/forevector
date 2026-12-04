/**
 * Forevector: taking a Live run's edits back, per piece or the whole run, as one undo step. Each
 * piece goes back to how the run first found it, through E's `bringBack` (a layer the run removed
 * comes back with what it held, one it made goes, one it changed gets its fields and place back).
 * Fields a person changed after the run are found first (`LiveLog.conflicts`); the person decides
 * whether they are overwritten, and those they keep are left as they are now.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import { bringBack } from '@/app/forevector/versions/engine/bring-back'
import type { MergeEditor } from '@/app/forevector/versions/engine/types'

import type { LiveLog } from './log'

/** A piece a person changed after the run, and the fields they changed. */
export interface LiveConflict {
  readonly id: string
  readonly name: string
  readonly fields: readonly string[]
}

/** The pieces among `ids` whose fields a person changed after the run left them. */
export function liveConflicts(
  graph: SceneGraph,
  log: LiveLog,
  ids: readonly string[]
): LiveConflict[] {
  return ids.flatMap((id) => {
    const fields = log.conflicts(graph, id)
    const piece = log.pieces.get(id)
    return fields.length > 0 && piece ? [{ id, name: piece.name || id, fields }] : []
  })
}

/** What happens to a person's later edit when its piece goes back. */
export type LaterEdits = 'overwrite' | 'keep'

export interface RevertResult {
  /** Pieces that went back (with what the run made or removed inside them). */
  readonly reverted: readonly string[]
  /** Pieces that could not, as going back would leave the document broken. */
  readonly refused: readonly string[]
}

/** Removed layers come back first, in the order they went; changed ones next; made ones go last. */
function inOrder(log: LiveLog, ids: Iterable<string>): string[] {
  const rank = { deleted: 0, updated: 1, created: 2 } as const
  const wanted = new Set(ids)
  return [...log.pieces.values()]
    .filter((piece) => wanted.has(piece.id))
    .map((piece, index) => ({ piece, index }))
    .toSorted((a, b) => rank[a.piece.op] - rank[b.piece.op] || a.index - b.index)
    .map(({ piece }) => piece.id)
}

/**
 * Brings `ids` back to how the run found them, with what the run made or removed inside them, as
 * one undo step labelled `label`. With `keep`, the fields a person changed after the run stay as
 * they are now; with `overwrite`, they go back too.
 */
export function revertLive(
  editor: MergeEditor,
  log: LiveLog,
  ids: readonly string[],
  options: { label: string; conflicts?: LaterEdits }
): RevertResult {
  const graph = editor.graph
  const all = inOrder(
    log,
    ids.flatMap((id) => log.inside(id))
  )
  const keep = new Map<string, string[]>()
  if (options.conflicts !== 'overwrite') {
    for (const { id, fields } of liveConflicts(graph, log, all)) keep.set(id, [...fields])
  }
  const reverted: string[] = []
  const refused: string[] = []
  editor.recordEdit({ label: options.label, ownStep: true }, () => {
    for (const id of all) {
      const piece = log.pieces.get(id)
      // A layer a person brought back or removed again after the run is theirs now.
      const fields = keep.get(id)
      if (fields?.some((field) => field === 'removed' || field === 'restored')) continue
      if (piece?.op === 'created' && fields && fields.length > 0) continue
      const result = bringBack(graph, id, log.priorFor(graph, id, fields))
      // Gone with what held it already: nothing is left to take back.
      if (result.refusal && result.refusal !== 'missing') refused.push(id)
      else reverted.push(id)
    }
  })
  editor.requestRender?.()
  log.forget(reverted)
  return { reverted, refused }
}
