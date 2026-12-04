import type { BlendMode, NodeType, SceneNode } from '@open-pencil/scene-graph'
import { LAYER_CONTAINER_TYPES } from '@open-pencil/scene-graph/node-defaults'

/**
 * How the Blending section names a layer's blend mode. Every layer is stored as Pass through by
 * default, as Figma stores it, but Figma shows Pass through only for layers whose children can
 * blend through them (frames, groups, components, instances, booleans, sections, slides) and shows
 * Normal for shapes, text and other leaves. This maps the display only; the stored value stays.
 */

type BlendLayer = Pick<SceneNode, 'type' | 'blendMode'>

/** Whether a layer of this kind can pass its children's blending through. */
export function passesThrough(type: NodeType): boolean {
  return LAYER_CONTAINER_TYPES.has(type) || type === 'BOOLEAN_OPERATION'
}

/** The mode the panel shows for one layer: a leaf's Pass through reads as Normal. */
export function shownBlendMode(layer: BlendLayer): BlendMode {
  return layer.blendMode === 'PASS_THROUGH' && !passesThrough(layer.type)
    ? 'NORMAL'
    : layer.blendMode
}

/** The mode shown for a selection, or null when its layers show different ones. */
export function shownSelectionBlendMode(layers: readonly BlendLayer[]): BlendMode | null {
  const shown = layers.map(shownBlendMode)
  const first = shown.at(0)
  if (first === undefined) return null
  return shown.every((mode) => mode === first) ? first : null
}

/** Pass through is offered only when every selected layer can pass blending through. */
export function offersPassThrough(layers: readonly BlendLayer[]): boolean {
  return layers.length > 0 && layers.every((layer) => passesThrough(layer.type))
}
