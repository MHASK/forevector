/**
 * Forevector: the engine as the branch lifecycle calls it (`engine/`, built by the engine's own
 * builder), behind one small port so tests can give a fake. The lifecycle never looks inside a
 * change set beyond its totals and a plan's unresolved conflicts.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import { diffThreeWay } from './engine/diff'
import { applyMerge, planMerge } from './engine/merge'
import { snapshotDocument } from './engine/snapshot'
import type {
  ChangeSet,
  Churn as EngineChurn,
  DocSnapshot,
  GraphProblem,
  MergeEditor,
  MergePlan,
  MergeResult,
  MergeSelection
} from './engine/types'
import { validateGraph } from './engine/validate'
import type { Churn } from './types'

export interface VersionsEngine {
  snapshot(graph: SceneGraph): DocSnapshot
  /** The branch's change against base, three-way with main; `main` = `base` for two-way. */
  diff(base: DocSnapshot, main: DocSnapshot, branch: DocSnapshot): ChangeSet
  plan(changes: ChangeSet, pick: MergeSelection): MergePlan
  /** Replays the plan onto main as one undo step labelled `label`. */
  apply(target: MergeEditor, plan: MergePlan, label: string): MergeResult
  validate(graph: SceneGraph): GraphProblem[]
}

export const versionsEngine: VersionsEngine = {
  snapshot: snapshotDocument,
  diff: (base, main, branch) => diffThreeWay(base, main, branch),
  plan: planMerge,
  apply: (target, plan, label) => applyMerge(target, plan, { label }),
  validate: validateGraph
}

/** The engine's churn as a branch record keeps it. */
export function recordChurn(churn: Pick<EngineChurn, 'add' | 'del'>): Churn {
  return { added: churn.add, removed: churn.del }
}
