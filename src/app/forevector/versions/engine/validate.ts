/**
 * Forevector: the structural check a merge must pass (diff.md § Merge). It reports parent cycles,
 * layers outside the tree, instances whose main component is gone, bindings to variables and
 * uses of styles the document no longer holds, and children listed twice. A merge refuses when
 * it would add a problem that was not there before; problems the document already had stay
 * its own.
 */
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { referencedStyleIds, sharedStyleLayers } from '@open-pencil/scene-graph/shared-styles'

import type { GraphProblem } from './types'

function problem(
  kind: GraphProblem['kind'],
  nodeId: string,
  ref: string | null,
  message: string
): GraphProblem {
  return { kind, nodeId, ref, message }
}

/** Children: each listed once, each there, each listed by one parent. */
function childProblems(
  graph: SceneGraph,
  node: SceneNode,
  listedBy: Map<string, string>,
  problems: GraphProblem[]
): void {
  const seen = new Set<string>()
  for (const childId of node.childIds) {
    if (seen.has(childId)) {
      problems.push(
        problem('duplicate-child', childId, node.id, `${node.name} lists a layer twice`)
      )
      continue
    }
    seen.add(childId)
    const child = graph.getNode(childId)
    if (!child) {
      problems.push(problem('orphan', node.id, childId, `${node.name} lists a layer that is gone`))
      continue
    }
    const other = listedBy.get(childId)
    if (other !== undefined && other !== node.id) {
      problems.push(
        problem('duplicate-child', childId, node.id, `${child.name} is listed by two parents`)
      )
    } else listedBy.set(childId, node.id)
  }
}

/** What a layer points at: its parent listing it, its main component, variables and styles. */
function referenceProblems(
  graph: SceneGraph,
  node: SceneNode,
  styles: ReadonlyMap<string, unknown>,
  problems: GraphProblem[]
): void {
  if (node.id !== graph.rootId) {
    const parent = node.parentId ? graph.getNode(node.parentId) : undefined
    if (!parent?.childIds.includes(node.id)) {
      problems.push(
        problem('orphan', node.id, node.parentId, `${node.name} is outside the layer tree`)
      )
    }
  }
  if (node.type === 'INSTANCE' && node.componentId && !graph.getNode(node.componentId)) {
    problems.push(
      problem(
        'missing-component',
        node.id,
        node.componentId,
        `${node.name} has lost its main component`
      )
    )
  }
  for (const variableId of Object.values(node.boundVariables)) {
    if (graph.variables.has(variableId)) continue
    problems.push(
      problem('missing-variable', node.id, variableId, `${node.name} uses a variable that is gone`)
    )
  }
  for (const styleId of referencedStyleIds(node)) {
    if (styles.has(styleId)) continue
    problems.push(
      problem('missing-style', node.id, styleId, `${node.name} uses a style that is gone`)
    )
  }
}

/** Cycles: walk up from each layer; a walk that meets itself before the root loops. */
function cycleProblems(graph: SceneGraph, problems: GraphProblem[]): void {
  const settled = new Set<string>([graph.rootId])
  for (const start of graph.nodes.keys()) {
    if (settled.has(start)) continue
    const path: string[] = []
    const onPath = new Set<string>()
    let id: string | null = start
    while (id && !settled.has(id)) {
      if (onPath.has(id)) {
        const name = graph.getNode(id)?.name ?? 'A layer'
        problems.push(problem('cycle', id, null, `${name} is its own ancestor`))
        break
      }
      onPath.add(id)
      path.push(id)
      id = graph.getNode(id)?.parentId ?? null
    }
    for (const visited of path) settled.add(visited)
  }
}

/** Every structural problem in the document, one pass over its layers. */
export function validateGraph(graph: SceneGraph): GraphProblem[] {
  const problems: GraphProblem[] = []
  const listedBy = new Map<string, string>()
  const styles = sharedStyleLayers(graph)
  for (const node of graph.nodes.values()) {
    childProblems(graph, node, listedBy, problems)
    referenceProblems(graph, node, styles, problems)
  }
  cycleProblems(graph, problems)
  return problems
}

function problemKey(item: GraphProblem): string {
  return `${item.kind}\u0000${item.nodeId}\u0000${item.ref ?? ''}`
}

/** Problems in `after` that `before` did not have. */
export function newProblems(
  before: readonly GraphProblem[],
  after: readonly GraphProblem[]
): GraphProblem[] {
  const known = new Set(before.map(problemKey))
  return after.filter((item) => !known.has(problemKey(item)))
}
