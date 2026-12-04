/**
 * Forevector: a Suggest run (Agent modes, Suggest). The agent edits a hidden copy of the document
 * the person is in, made from it as the run starts (`base`); what it changed shows in that
 * document as suggestions, live while it works. A person accepts them, per piece or frame, into
 * the document (E's `planMerge` and `applyMerge`, one undo step), or rejects them, which takes
 * them back out of the copy (E's `bringBack`). The suggestions are this device's: the copy is
 * never saved or sent, only what is accepted reaches the document.
 */
import { shallowRef, type ShallowRef } from 'vue'

import { bringBack } from '@/app/forevector/versions/engine/bring-back'
import { diffThreeWay } from '@/app/forevector/versions/engine/diff'
import { applyMerge, planMerge } from '@/app/forevector/versions/engine/merge'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import type {
  ChangeSet,
  DocSnapshot,
  MergeEditor,
  MergeResolutions,
  MergeResult,
  Piece
} from '@/app/forevector/versions/engine/types'
import type { TaskId } from '@/app/forevector/work/types'

export interface SuggestSession<Editor extends MergeEditor = MergeEditor> {
  readonly taskId: TaskId
  readonly runId: string
  /** The agent's name, as the bar says it: "Claude is suggesting…". */
  readonly agent: string
  /** The document the person is in, which accepted suggestions go into. */
  readonly target: Editor
  /** The hidden copy the agent edits. */
  readonly copy: Editor
  /** The document as the run found it. */
  readonly base: DocSnapshot
  /** The suggestions still waiting for a person, as the last refresh found them. */
  readonly changes: ShallowRef<ChangeSet | null>
  /** Pieces a person decided on, by what they suggested then, so a new suggestion shows again. */
  readonly decided: Map<string, string>
  active: boolean
}

/** What a piece suggests, so deciding on it covers that suggestion and not a later one. */
function signature(piece: Piece): string {
  return JSON.stringify([
    piece.status,
    piece.properties.map((change) => [change.key, change.branch])
  ])
}

export function beginSuggest<Editor extends MergeEditor>(options: {
  taskId: TaskId
  runId: string
  agent: string
  target: Editor
  base: DocSnapshot
  copy: Editor
}): SuggestSession<Editor> {
  return {
    ...options,
    changes: shallowRef<ChangeSet | null>(null),
    decided: new Map(),
    active: true
  }
}

/** The suggestions still waiting, frames and totals counted over them alone. */
function pending(changes: ChangeSet, decided: ReadonlyMap<string, string>): ChangeSet {
  const pieces = changes.pieces.filter((piece) => decided.get(piece.id) !== signature(piece))
  const ids = new Set(pieces.map((piece) => piece.id))
  const frames = changes.frames
    .map((frame) => ({ ...frame, pieceIds: frame.pieceIds.filter((id) => ids.has(id)) }))
    .filter((frame) => frame.pieceIds.length > 0)
  const churn = pieces.reduce(
    (sum, piece) => ({ add: sum.add + piece.churn.add, del: sum.del + piece.churn.del }),
    { add: 0, del: 0 }
  )
  return {
    ...changes,
    pieces,
    frames,
    totals: {
      ...changes.totals,
      churn,
      pieces: pieces.length,
      frames: frames.length,
      conflicts: pieces.filter((piece) => piece.conflict !== 'none').length,
      nudges: pieces.filter((piece) => piece.nudge).length
    }
  }
}

/** Reads the copy against the document again: what the agent suggests now. */
export function refreshSuggestions(session: SuggestSession): ChangeSet {
  const changes = diffThreeWay(
    session.base,
    snapshotDocument(session.target.graph),
    snapshotDocument(session.copy.graph),
    { viewKeys: false }
  )
  const waiting = pending(changes, session.decided)
  session.changes.value = waiting
  return waiting
}

function picked(
  changes: ChangeSet,
  pick: { pieces?: readonly string[]; frames?: readonly string[] }
) {
  const frames = new Set(pick.frames)
  const pieces = new Set(pick.pieces)
  for (const frame of changes.frames) {
    if (frames.has(frame.id)) for (const id of frame.pieceIds) pieces.add(id)
  }
  return changes.pieces.filter((piece) => pieces.has(piece.id))
}

/**
 * Accepts suggestions into the document, as one undo step labelled `label`: the picked pieces, or
 * every piece of the picked frames, with what they need. Where the person changed the same thing
 * meanwhile, accepting takes the suggestion.
 */
export function acceptSuggestions(
  session: SuggestSession,
  pick: { pieces?: readonly string[]; frames?: readonly string[] },
  label: string
): MergeResult {
  const changes = refreshSuggestions(session)
  const chosen = picked(changes, pick)
  const resolutions: MergeResolutions = {}
  for (const piece of chosen) if (piece.conflict !== 'none') resolutions[piece.id] = 'branch'
  const plan = planMerge(changes, { pieces: chosen.map((piece) => piece.id), resolutions })
  const result = applyMerge(session.target, plan, { label })
  if (result.applied) {
    for (const piece of chosen) session.decided.set(piece.id, signature(piece))
  }
  refreshSuggestions(session)
  return result
}

/** Rejects suggestions: they go back out of the copy, so the agent works on without them. */
export function rejectSuggestions(
  session: SuggestSession,
  pick: { pieces?: readonly string[]; frames?: readonly string[] }
): string[] {
  const changes = session.changes.value ?? refreshSuggestions(session)
  const rejected: string[] = []
  for (const piece of picked(changes, pick)) {
    const result = bringBack(session.copy, piece.id, session.base, {
      label: `Rejected ${piece.name}`
    })
    if (!result.refusal) rejected.push(piece.id)
  }
  refreshSuggestions(session)
  return rejected
}
