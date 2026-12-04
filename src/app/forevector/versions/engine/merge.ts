/**
 * Forevector: merging a branch's pieces into main (diff.md § Merge = semantic replay).
 *
 * `planMerge` picks pieces (all, some, or every piece of some frames), pulls in what they need
 * and says why, and applies conflict resolutions. `applyMerge` writes the plan into main through
 * the graph's normal mutation paths as one recorded edit, so it is one undo step and reaches
 * collaborators like any edit, then checks the document and takes the whole edit back if the
 * merge would leave a new problem.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'

import { entryOf } from './codec'
import { addChurn, emptyChurn } from './diff/pieces'
import { PieceIndex, Selection, opOf, orderSteps, resolvePiece } from './plan'
import {
  ReplayTouches,
  createLayer,
  createSubtree,
  deleteLayer,
  graphOf,
  indexFor,
  placeLayer,
  runAsEdit,
  settle,
  writeCollection,
  writeFields,
  writeVariable
} from './replay'
import type {
  ApplyOptions,
  ChangeSet,
  GraphProblem,
  MergeEditor,
  MergePlan,
  MergeResult,
  MergeSelection,
  MergeStep,
  PieceReplay,
  UnresolvedConflict
} from './types'
import { newProblems, validateGraph } from './validate'

const DEFAULT_LABEL = 'Merge'

/**
 * What a merge applies: the picked pieces (all when nothing is picked; every piece of a picked
 * frame), the pieces they need, each with its reason, in an order that creates parents before
 * children and deletes last, and the conflicts still waiting for a choice.
 */
export function planMerge(changeSet: ChangeSet, selection: MergeSelection = {}): MergePlan {
  const picked = new Selection(new PieceIndex(changeSet))
  picked.pick(selection)
  picked.close()

  const unresolved: UnresolvedConflict[] = []
  const skipped: string[] = []
  const replay: Record<string, PieceReplay> = {}
  const steps: MergeStep[] = []
  const churn = emptyChurn()
  for (const piece of changeSet.pieces) {
    const why = picked.reasons.get(piece.id)
    const resolved = why ? resolvePiece(piece, selection.resolutions) : null
    if (!why || !resolved || resolved.kind === 'skip') {
      skipped.push(piece.id)
      continue
    }
    if (resolved.kind === 'open') {
      unresolved.push(resolved.conflict)
      continue
    }
    replay[piece.id] = resolved.replay
    const op = opOf(piece, resolved.replay)
    steps.push({
      pieceId: piece.id,
      kind: piece.kind,
      op,
      reason: why.reason,
      neededBy: why.neededBy,
      keys: op === 'create' || op === 'delete' ? [] : resolved.keys,
      note: why.note
    })
    addChurn(churn, piece.churn)
  }

  const ordered = orderSteps(steps)
  return {
    steps: ordered,
    dependencies: ordered.filter((step) => step.reason !== 'picked' && step.reason !== 'in-frame'),
    unresolved,
    skipped,
    replay,
    churn
  }
}

class MergeRefusalError extends Error {
  override readonly name = 'MergeRefusalError'

  constructor(readonly problems: GraphProblem[]) {
    super('The merge would leave problems in the document')
  }
}

/** Creates a layer the branch added (or main deleted); false when its parent is not there. */
function createStep(
  graph: SceneGraph,
  step: MergeStep,
  replay: PieceReplay,
  touches: ReplayTouches
) {
  const node = replay.node
  if (!node) return false
  const place = replay.place
  const parentId = place?.parentId ?? node.parentId
  if (!parentId || !graph.getNode(parentId)) return false
  const index = place ? indexFor(graph, place, parentId, step.pieceId) : node.index
  createLayer(graph, node, parentId, index, touches)
  if (replay.subtree) createSubtree(graph, replay.subtree, touches)
  return true
}

function updateStep(
  graph: SceneGraph,
  step: MergeStep,
  replay: PieceReplay,
  touches: ReplayTouches
) {
  if (replay.place) placeLayer(graph, step.pieceId, replay.place, touches)
  if (replay.fields || replay.absent) {
    writeFields(graph, step.pieceId, replay.fields ?? {}, replay.absent ?? [], touches)
  }
  for (const extra of replay.extra ?? []) writeFields(graph, extra.id, extra.fields, [], touches)
  return true
}

/** Writes one step; false when it had nothing it could write. */
function writeStep(
  graph: SceneGraph,
  step: MergeStep,
  replay: PieceReplay,
  touches: ReplayTouches
) {
  const removing = step.op === 'delete'
  if (step.kind === 'collection') {
    writeCollection(graph, step.pieceId, removing ? null : (replay.collection ?? null), touches)
    return true
  }
  if (step.kind === 'variable') {
    writeVariable(graph, step.pieceId, removing ? null : (replay.variable ?? null), touches)
    return true
  }
  if (removing) {
    deleteLayer(graph, step.pieceId, touches)
    return true
  }
  if (step.op === 'create' && replay.node) return createStep(graph, step, replay, touches)
  return updateStep(graph, step, replay, touches)
}

/** Writes the plan's steps into `graph`; returns how many wrote something. */
function writeSteps(graph: SceneGraph, plan: MergePlan): number {
  const touches = new ReplayTouches()
  let written = 0
  for (const step of plan.steps) {
    const replay = entryOf(plan.replay, step.pieceId)
    if (replay && writeStep(graph, step, replay, touches)) written++
  }
  settle(graph, touches)
  return written
}

/**
 * Replays `plan` onto main as one undo step labelled `options.label` ("Merged Make onboarding
 * dark (#4)"). It refuses, changing nothing, while conflicts are unresolved or when the merged
 * document would have a problem it did not have before (`validateGraph`).
 */
export function applyMerge(
  target: MergeEditor | SceneGraph,
  plan: MergePlan,
  options: ApplyOptions = {}
): MergeResult {
  if (plan.unresolved.length > 0) {
    return { applied: false, refusal: 'unresolved', problems: [], steps: 0, error: null }
  }
  const graph = graphOf(target)
  const before = validateGraph(graph)
  let steps = 0
  try {
    runAsEdit(target, options.label ?? DEFAULT_LABEL, () => {
      steps = writeSteps(graph, plan)
      const fresh = newProblems(before, validateGraph(graph))
      if (fresh.length > 0) throw new MergeRefusalError(fresh)
    })
  } catch (error) {
    if (error instanceof MergeRefusalError) {
      return {
        applied: false,
        refusal: 'problems',
        problems: error.problems,
        steps: 0,
        error: null
      }
    }
    return { applied: false, refusal: 'failed', problems: [], steps: 0, error: errorMessage(error) }
  }
  return { applied: true, refusal: null, problems: [], steps, error: null }
}
