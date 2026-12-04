import { groupBy } from 'es-toolkit'

import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { embedsLayer, isGeneratedFrame } from '@open-pencil/scene-graph/generated'
import type { Color } from '@open-pencil/scene-graph/primitives'

import { getNodeEditCapability } from '#core/editor/capabilities'

/**
 * Forevector: Find and Replace Color, as Sketch has it and Figma does not: every solid fill and
 * stroke that shows a colour, or a colour variable, across some layers or a whole file, given
 * another colour or variable in one undo step. As in Selection colors, a colour is a paint's
 * colour without alpha beside the paint's opacity; effects and gradients are left out.
 */

export type PaintList = 'fills' | 'strokes'
const PAINT_LISTS: readonly PaintList[] = ['fills', 'strokes']

/** What a solid paint shows: a colour of its own, or the colour variable it is bound to. */
export type ColorSource =
  | { kind: 'color'; color: Color; opacity: number }
  | { kind: 'variable'; variableId: string }

/** A colour or variable some paints use, and how many. */
export interface DocumentColor {
  source: ColorSource
  count: number
}

/** One paint showing a colour: the layer, its list and the paint's place in it. */
export interface ColorUse {
  nodeId: string
  list: PaintList
  index: number
}

/** The binding path of a paint's colour, as layers keep their variable bindings. */
export function paintColorPath(list: PaintList, index: number): string {
  return `${list}/${index}/color`
}

/** A key two sources share when the panel would show them as one row. */
export function colorSourceKey(source: ColorSource): string {
  if (source.kind === 'variable') return `variable:${source.variableId}`
  const channel = (value: number) => Math.round(value * 255)
  const { r, g, b } = source.color
  return `color:${channel(r)},${channel(g)},${channel(b)},${Math.round(source.opacity * 100)}`
}

function paintSource(node: SceneNode, list: PaintList, index: number, paint: Fill) {
  if (paint.type !== 'SOLID' || !paint.visible) return null
  const variableId = node.boundVariables[paintColorPath(list, index)]
  if (variableId) return { kind: 'variable', variableId } satisfies ColorSource
  return {
    kind: 'color',
    color: { ...paint.color, a: 1 },
    opacity: paint.opacity * paint.color.a
  } satisfies ColorSource
}

/**
 * Visits every layer in and under `layerIds` once, as the layers panel lists them: no internal
 * layers, and of a generated frame only the layers it embeds. A page is gone through, not visited:
 * its background is no layer's colour.
 */
function eachLayer(
  graph: SceneGraph,
  layerIds: readonly string[],
  visit: (node: SceneNode) => void
) {
  const seen = new Set<string>()
  const stack = [...layerIds]
  while (stack.length > 0) {
    const id = stack.pop()
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    const node = graph.getNode(id)
    if (!node || node.internalOnly) continue
    if (node.type !== 'CANVAS') visit(node)
    const generated = isGeneratedFrame(node)
    for (const childId of node.childIds) {
      const child = graph.getNode(childId)
      if (child && (!generated || embedsLayer(node, child))) stack.push(childId)
    }
  }
}

function eachUse(
  graph: SceneGraph,
  layerIds: readonly string[],
  visit: (use: ColorUse, source: ColorSource) => void
) {
  eachLayer(graph, layerIds, (node) => {
    for (const list of PAINT_LISTS) {
      node[list].forEach((paint, index) => {
        const source = paintSource(node, list, index, paint)
        if (source) visit({ nodeId: node.id, list, index }, source)
      })
    }
  })
}

/** The colours and variables the layers in and under `layerIds` use, most used first. */
export function documentColors(graph: SceneGraph, layerIds: readonly string[]): DocumentColor[] {
  const colors = new Map<string, DocumentColor>()
  eachUse(graph, layerIds, (_, source) => {
    const key = colorSourceKey(source)
    const known = colors.get(key)
    if (known) known.count++
    else colors.set(key, { source, count: 1 })
  })
  return [...colors.entries()]
    .sort(([keyA, a], [keyB, b]) => b.count - a.count || keyA.localeCompare(keyB))
    .map(([, color]) => color)
}

/** Every paint in and under `layerIds` that shows `source`. */
export function colorUses(
  graph: SceneGraph,
  layerIds: readonly string[],
  source: ColorSource
): ColorUse[] {
  const key = colorSourceKey(source)
  const uses: ColorUse[] = []
  eachUse(graph, layerIds, (use, found) => {
    if (colorSourceKey(found) === key) uses.push(use)
  })
  return uses
}

/**
 * What the paints get: a colour of their own, at `opacity` or, without it, each at the opacity it
 * showed; or a colour variable.
 */
export type ColorTarget =
  | { kind: 'color'; color: Color; opacity?: number }
  | { kind: 'variable'; variableId: string }

/** The editor's actions a colour replacement takes, each recorded in the history. */
export interface ColorReplaceEditor {
  graph: SceneGraph
  undo: { runBatch<T>(label: string, run: () => T): T }
  updateNodeWithUndo(id: string, changes: Partial<SceneNode>, label?: string): void
  bindVariable(id: string, path: string, variableId: string): void
  unbindVariable(id: string, path: string): void
}

/** `paints` with those at `indexes` given the colour `to`. */
function recolored<T extends Fill>(
  paints: readonly T[],
  indexes: ReadonlySet<number>,
  to: Extract<ColorTarget, { kind: 'color' }>
): T[] {
  return paints.map((paint, index) =>
    indexes.has(index)
      ? {
          ...paint,
          color: { ...to.color, a: 1 },
          opacity: to.opacity ?? paint.opacity * paint.color.a
        }
      : paint
  )
}

/**
 * Gives every paint in `uses` the colour or variable `to`, as one undo step labelled `label`. A
 * paint bound to a variable is unbound for a colour; one bound to a variable keeps its opacity.
 * Returns how many paints changed; a use whose paint is gone or no longer solid is skipped, as is
 * a layer of a library that is open read-only.
 */
export function replaceColorUses(
  editor: ColorReplaceEditor,
  uses: readonly ColorUse[],
  to: ColorTarget,
  label: string
): number {
  const byNode = groupBy(uses, (use) => use.nodeId)
  let changed = 0
  editor.undo.runBatch(label, () => {
    for (const [nodeId, nodeUses] of Object.entries(byNode)) {
      const node = editor.graph.getNode(nodeId)
      if (!node || !getNodeEditCapability(editor.graph, nodeId).editable) continue
      const live = nodeUses.filter((use) => node[use.list].at(use.index)?.type === 'SOLID')
      if (to.kind === 'variable') {
        for (const use of live) {
          editor.bindVariable(nodeId, paintColorPath(use.list, use.index), to.variableId)
        }
        changed += live.length
        continue
      }
      for (const use of live) {
        const path = paintColorPath(use.list, use.index)
        if (path in node.boundVariables) editor.unbindVariable(nodeId, path)
      }
      const current = editor.graph.getNode(nodeId)
      if (!current) continue
      const fillIndexes = new Set(
        live.filter((use) => use.list === 'fills').map((use) => use.index)
      )
      const strokeIndexes = new Set(
        live.filter((use) => use.list === 'strokes').map((use) => use.index)
      )
      changed += fillIndexes.size + strokeIndexes.size
      editor.updateNodeWithUndo(
        nodeId,
        {
          ...(fillIndexes.size > 0 && { fills: recolored(current.fills, fillIndexes, to) }),
          ...(strokeIndexes.size > 0 && { strokes: recolored(current.strokes, strokeIndexes, to) })
        },
        label
      )
    }
  })
  return changed
}
