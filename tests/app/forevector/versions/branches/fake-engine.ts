/**
 * A small engine for the lifecycle's tests, so they do not wait on the real one: it compares the
 * name and width of each layer by id, calls a layer both sides changed to different values a
 * conflict, and replays the branch's values onto main in one recorded edit.
 */
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { asDouble } from '@open-pencil/test-support/doubles'

import type {
  ChangeSet,
  DocSnapshot,
  MergePlan,
  Piece,
  UnresolvedConflict
} from '@/app/forevector/versions/engine/types'
import type { VersionsEngine } from '@/app/forevector/versions/ports'

const KEYS = ['name', 'width'] as const
type Values = Pick<SceneNode, (typeof KEYS)[number]>

function piece(id: string, name: string, keys: string[], conflictKeys: string[]): Piece {
  return {
    id,
    kind: 'layer',
    status: 'modified',
    name,
    previousName: null,
    nodeType: 'RECTANGLE',
    path: [name],
    pathText: name,
    pageId: null,
    frameId: null,
    parentId: null,
    styleId: null,
    properties: [],
    churn: { add: keys.length, del: keys.length },
    conflict: conflictKeys.length ? 'property' : 'none',
    conflictKeys,
    deletedOn: null,
    isCause: false,
    nudge: false,
    effectIds: [],
    replay: {}
  }
}

export function fakeEngine(): VersionsEngine {
  const graphs = new WeakMap<DocSnapshot, SceneGraph>()
  const branchValues = new WeakMap<ChangeSet, Map<string, Partial<Values>>>()
  const writes = new WeakMap<MergePlan, Map<string, Partial<Values>>>()

  const graphOf = (snapshot: DocSnapshot) => {
    const graph = graphs.get(snapshot)
    if (!graph) throw new Error('Not a snapshot of this engine')
    return graph
  }

  return {
    snapshot(graph) {
      const snapshot = asDouble<DocSnapshot>({})
      graphs.set(snapshot, graph)
      return snapshot
    },
    diff(baseSnapshot, mainSnapshot, branchSnapshot) {
      const [base, main, branch] = [baseSnapshot, mainSnapshot, branchSnapshot].map(graphOf)
      const pieces: Piece[] = []
      const values = new Map<string, Partial<Values>>()
      let churn = 0
      for (const after of branch.nodes.values()) {
        const before = base.getNode(after.id)
        if (!before) continue
        const now = main.getNode(after.id) ?? before
        const keys = KEYS.filter((key) => after[key] !== before[key])
        if (!keys.length) continue
        const conflicts = keys.filter((key) => now[key] !== before[key] && now[key] !== after[key])
        values.set(after.id, Object.fromEntries(keys.map((key) => [key, after[key]])))
        pieces.push(piece(after.id, after.name, keys, conflicts))
        churn += keys.length
      }
      const changes: ChangeSet = {
        twoWay: baseSnapshot === mainSnapshot,
        pieces,
        frames: [],
        effects: [],
        totals: {
          churn: { add: churn, del: churn },
          pieces: pieces.length,
          frames: 0,
          affectedFrames: 0,
          conflicts: pieces.filter((p) => p.conflict !== 'none').length,
          nudges: 0
        }
      }
      branchValues.set(changes, values)
      return changes
    },
    plan(changes, pick) {
      const values = branchValues.get(changes) ?? new Map<string, Partial<Values>>()
      const picked = changes.pieces.filter((p) => (pick.pieces ?? [p.id]).includes(p.id))
      const unresolved: UnresolvedConflict[] = []
      const planned = new Map<string, Partial<Values>>()
      for (const p of picked) {
        const choice = pick.resolutions?.[p.id]
        if (p.conflict !== 'none' && !choice) {
          unresolved.push({ pieceId: p.id, kind: 'property', keys: p.conflictKeys })
          continue
        }
        if (choice === 'main') continue
        planned.set(p.id, values.get(p.id) ?? {})
      }
      const plan: MergePlan = {
        steps: [],
        dependencies: [],
        unresolved,
        skipped: changes.pieces.filter((p) => !planned.has(p.id)).map((p) => p.id),
        replay: {},
        churn: changes.totals.churn
      }
      writes.set(plan, planned)
      return plan
    },
    apply(target, plan, label) {
      if (plan.unresolved.length) {
        return { applied: false, refusal: 'unresolved', problems: [], steps: 0, error: null }
      }
      const planned = writes.get(plan) ?? new Map<string, Partial<Values>>()
      target.recordEdit({ label }, () => {
        for (const [id, changes] of planned) target.graph.updateNode(id, changes)
      })
      return { applied: true, refusal: null, problems: [], steps: planned.size, error: null }
    },
    validate: () => []
  }
}
