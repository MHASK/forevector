/**
 * Forevector: agents' Swap instance and Reset overrides, the same operations as the Design
 * panel's instance menu (`editor/components/overrides.ts`).
 */
import * as v from 'valibot'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { assertNodeEditable } from '#core/editor/capabilities'
import {
  OVERRIDE_PROPERTIES,
  overriddenProperties,
  resetOverrides
} from '#core/editor/components/overrides'
import { getDefaultVariantForComponentSet } from '#core/editor/components/variants/model'
import { graphOf } from '#core/figma-api/graph'
import { defineTool, nodeSummary, toolFailure } from '#core/tools/schema'

/** The component a swap shows: a component set's default variant, or the component itself. */
function swapComponent(graph: SceneGraph, id: string): SceneNode | undefined {
  const node = graph.getNode(id)
  if (node?.type === 'COMPONENT_SET') return getDefaultVariantForComponentSet(graph, node.id)
  return node?.type === 'COMPONENT' ? node : undefined
}

export const swapInstance = defineTool({
  name: 'swap_instance',

  description:
    'Swap instances to another component, keeping overrides on layers whose names match. A ' +
    'component set swaps to its default variant.',
  execution: { kind: 'sync', mutation: 'document' },
  input: v.strictObject({
    ids: v.pipe(v.array(v.string()), v.minLength(1), v.description('Instance node IDs')),
    component_id: v.pipe(v.string(), v.description('Component or component set node ID'))
  }),
  execute: (figma, { ids, component_id }) => {
    const component = swapComponent(graphOf(figma), component_id)
    if (!component) return { error: `Component "${component_id}" not found` }
    const main = figma.getNodeById(component.id)
    if (!main) return { error: `Component "${component_id}" not found` }
    const swapped = []
    try {
      for (const id of ids) {
        const instance = figma.getNodeById(id)
        if (instance?.type !== 'INSTANCE') return { error: `Instance "${id}" not found` }
        instance.swapComponent(main)
        swapped.push(nodeSummary(instance))
      }
    } catch (error) {
      return toolFailure(error)
    }
    return { swapped, component: nodeSummary(main) }
  }
})

export const resetInstanceOverrides = defineTool({
  name: 'reset_overrides',

  description:
    'Reset instance overrides, as the instance menu does: every change on an instance (all of ' +
    'its layers) or on a layer inside one, or only one property. Values set by component ' +
    'properties stay. Returns the properties each node still overrides.',
  execution: { kind: 'sync', mutation: 'document' },
  input: v.strictObject({
    ids: v.pipe(
      v.array(v.string()),
      v.minLength(1),
      v.description('Instance node IDs, or IDs of layers inside instances')
    ),
    property: v.optional(
      v.pipe(
        v.picklist(OVERRIDE_PROPERTIES),
        v.description('Reset only this property; omit to reset all changes')
      )
    )
  }),
  execute: (figma, { ids, property }) => {
    const graph = graphOf(figma)
    const reset: { id: string; reset: boolean; remaining: string[] }[] = []
    try {
      for (const id of ids) {
        if (!graph.getNode(id)) return { error: `Node "${id}" not found` }
        assertNodeEditable(graph, id)
        const result = resetOverrides(graph, id, property)
        const nodeId = result?.nodeId ?? id
        reset.push({ id: nodeId, reset: !!result, remaining: overriddenProperties(graph, nodeId) })
      }
    } catch (error) {
      return toolFailure(error)
    }
    return { nodes: reset }
  }
})
