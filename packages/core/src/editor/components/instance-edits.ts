import type { SceneNode, SymbolLink } from '@open-pencil/scene-graph'
import {
  canCreateInstance,
  findInstanceAncestor,
  instanceMainComponent
} from '@open-pencil/scene-graph/instances'

import { assertNodeEditable } from '#core/editor/capabilities'
import { becomesComponent, componentWrapProps } from '#core/editor/components/create'
import {
  canPushOverrides,
  hasOverrides,
  overriddenProperties,
  pushOverridesToMain,
  resetOverrides,
  type OverrideProperty
} from '#core/editor/components/overrides'
import { reapplyInstanceComponentProperties } from '#core/editor/components/properties'
import { getDefaultVariantForComponentSet } from '#core/editor/components/variants/model'
import { recordEdit } from '#core/editor/history/edit'
import { wrapNodes } from '#core/editor/structure/container-wrap'
import type { EditorContext } from '#core/editor/types'

const COMPONENT_TYPES = new Set<SceneNode['type']>(['COMPONENT', 'COMPONENT_SET'])

/** The layers of a selection no other selected layer holds, as Figma takes them for components. */
function outermostLayers(ctx: EditorContext, nodes: readonly SceneNode[]): SceneNode[] {
  const ids = new Set(nodes.map((node) => node.id))
  return nodes.filter(
    (node) => !node.parentId || !ctx.graph.closest(node.parentId, (above) => ids.has(above.id))
  )
}

/**
 * Forevector: Figma's instance essentials as editor actions, each one undo step: Reset (all
 * changes or one property), Push changes to main component, Swap instance, Create multiple
 * components, and a component's description and documentation link.
 */
export function createInstanceEditActions(ctx: EditorContext) {
  function getOverriddenProperties(nodeId: string): OverrideProperty[] {
    return overriddenProperties(ctx.graph, nodeId)
  }

  function hasInstanceOverrides(nodeId: string): boolean {
    return hasOverrides(ctx.graph, nodeId)
  }

  /**
   * Resets the layers' edits: one property's, or all of them (an instance's include every layer
   * inside it). A swap reset puts a new copy in the old one's place, which the selection follows.
   */
  function resetInstanceOverrides(nodeIds: readonly string[], property?: OverrideProperty) {
    const ids = nodeIds.filter((id) => ctx.graph.getNode(id))
    if (ids.length === 0) return false
    for (const id of ids) assertNodeEditable(ctx.graph, id)
    let reset = false
    recordEdit(
      ctx,
      { label: property ? 'Reset override' : 'Reset all changes', restoresSelection: true },
      () => {
        const shown: string[] = []
        for (const id of ids) {
          const result = resetOverrides(ctx.graph, id, property)
          if (result) reset = true
          shown.push(result?.nodeId ?? id)
        }
        for (const id of ids) ctx.runLayoutForNode(id)
        if (shown.some((id, index) => id !== ids[index])) ctx.setSelectedIds(new Set(shown))
      }
    )
    ctx.requestRender()
    return reset
  }

  function canPushOverridesToMainComponent(instanceId: string): boolean {
    return canPushOverrides(ctx.graph, instanceId)
  }

  /** Figma's "Push changes to main component"; every other instance follows the main component. */
  function pushOverridesToMainComponent(instanceId: string): boolean {
    if (!canPushOverrides(ctx.graph, instanceId)) return false
    const changed = recordEdit(ctx, { label: 'Push changes to main component' }, () => {
      const layers = pushOverridesToMain(ctx.graph, instanceId)
      for (const id of layers) ctx.runLayoutForNode(id)
      ctx.runLayoutForNode(instanceId)
      return layers
    })
    ctx.requestRender()
    return changed.length > 0
  }

  /** The component a swap to `componentId` shows: a component set swaps to its default variant. */
  function swapComponentFor(componentId: string): SceneNode | undefined {
    const node = ctx.graph.getNode(componentId)
    if (node?.type === 'COMPONENT_SET') return getDefaultVariantForComponentSet(ctx.graph, node.id)
    return node?.type === 'COMPONENT' ? node : undefined
  }

  /**
   * Figma's Swap instance: each instance shows `componentId` instead, keeping its overrides on
   * layers whose names match. Instances that would hold their new component are left alone.
   */
  function swapInstances(instanceIds: readonly string[], componentId: string): boolean {
    const component = swapComponentFor(componentId)
    if (!component) return false
    const instances = instanceIds
      .map((id) => ctx.graph.getNode(id))
      .filter(
        (node): node is SceneNode =>
          node?.type === 'INSTANCE' &&
          // A nested copy points at its component's layer; its main component is past that.
          instanceMainComponent(ctx.graph, node)?.id !== component.id &&
          (!node.parentId || canCreateInstance(ctx.graph, component.id, node.parentId))
      )
    if (instances.length === 0) return false
    for (const instance of instances) assertNodeEditable(ctx.graph, instance.id)
    recordEdit(ctx, { label: 'Swap instance' }, () => {
      for (const instance of instances) {
        ctx.graph.swapInstanceComponent(instance.id, component.id)
        reapplyInstanceComponentProperties(ctx, instance.id)
        ctx.runLayoutForNode(instance.id)
      }
    })
    ctx.requestRender()
    return true
  }

  /**
   * Figma's "Create multiple components": each outermost selected layer becomes a component of
   * its own, a frame or group in place and any other layer wrapped, in one undo step.
   */
  function createMultipleComponents(nodes: readonly SceneNode[]): string[] {
    const layers = outermostLayers(ctx, nodes).filter(
      (node) =>
        !COMPONENT_TYPES.has(node.type) &&
        node.parentId &&
        !findInstanceAncestor(ctx.graph, node.parentId)
    )
    if (layers.length === 0) return []
    const created = recordEdit(
      ctx,
      { label: 'Create multiple components', restoresSelection: true },
      () => {
        const ids = layers.map((node) => {
          if (becomesComponent(node)) {
            ctx.graph.updateNode(node.id, { type: 'COMPONENT' })
            return node.id
          }
          const parentId = node.parentId ?? ctx.state.currentPageId
          const index = ctx.graph.getNode(parentId)?.childIds.indexOf(node.id) ?? -1
          return wrapNodes(
            ctx.graph,
            'COMPONENT',
            [node],
            parentId,
            index < 0 ? undefined : index,
            componentWrapProps([node])
          ).id
        })
        ctx.setSelectedIds(new Set(ids))
        return ids
      }
    )
    ctx.requestRender()
    return created
  }

  function componentNode(id: string): SceneNode | undefined {
    const node = ctx.graph.getNode(id)
    return node && COMPONENT_TYPES.has(node.type) ? node : undefined
  }

  /** A component's, set's, or variant's description, shown with it in Assets and on its instances. */
  function setComponentDescription(componentId: string, description: string): boolean {
    const node = componentNode(componentId)
    if (!node || node.symbolDescription === description) return false
    assertNodeEditable(ctx.graph, node.id)
    recordEdit(ctx, { label: 'Edit description' }, () => {
      ctx.graph.updateNode(node.id, { symbolDescription: description })
    })
    return true
  }

  /** A component's documentation link; an empty `uri` removes it. */
  function setComponentDocumentationLink(componentId: string, uri: string): boolean {
    const node = componentNode(componentId)
    if (!node) return false
    const links: SymbolLink[] = uri
      ? [{ ...node.symbolLinks[0], uri }, ...node.symbolLinks.slice(1)]
      : node.symbolLinks.slice(1)
    if ((node.symbolLinks[0]?.uri ?? '') === uri) return false
    assertNodeEditable(ctx.graph, node.id)
    recordEdit(ctx, { label: 'Edit documentation link' }, () => {
      ctx.graph.updateNode(node.id, { symbolLinks: links })
    })
    return true
  }

  return {
    getOverriddenProperties,
    hasInstanceOverrides,
    resetInstanceOverrides,
    canPushOverridesToMainComponent,
    pushOverridesToMainComponent,
    swapInstances,
    createMultipleComponents,
    setComponentDescription,
    setComponentDocumentationLink
  }
}
