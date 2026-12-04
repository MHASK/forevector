import type { NodeChange } from '@open-pencil/kiwi/fig/codec'
import type { Effect, SceneNode } from '@open-pencil/scene-graph'
import { OPEN_PENCIL_PLUGIN_DATA, withPluginData } from '@open-pencil/scene-graph/plugin-data'
import {
  restoreShaderEffects,
  shaderEffectNotes,
  type ShaderEffectsRecord
} from '@open-pencil/scene-graph/shaders'

import { readNodeChangePluginData } from './plugin-data'

/**
 * Forevector: a layer's shader effects in a `.fig` file. Kiwi has no effect type for them, and
 * Figma's own shader effect names a shader from its library, which ours are not, so the record
 * leaves them out of its effects and notes each one, whole, at its place among them; the file
 * reopens with them there. Figma shows the layer without them.
 */
export function applyShaderEffectsPluginData(
  node: Pick<SceneNode, 'effects' | 'pluginData'>
): void {
  const notes = shaderEffectNotes(node.effects)
  node.pluginData = withPluginData(
    node.pluginData,
    OPEN_PENCIL_PLUGIN_DATA.shaderEffects,
    notes.length > 0 ? { effects: notes } : undefined
  )
}

/** A `.fig` record's note of its layer's shader effects. */
export function extractShaderEffects(
  nc: Pick<NodeChange, 'pluginData'>
): ShaderEffectsRecord | undefined {
  return readNodeChangePluginData(nc, OPEN_PENCIL_PLUGIN_DATA.shaderEffects)
}

/**
 * `effects`, as a record's effects read them, with the shader effects its note keeps put back at
 * their places, and `boundVariables` moved to follow the effects they bind.
 */
export function withShaderEffects(
  nc: Pick<NodeChange, 'pluginData'>,
  effects: readonly Effect[],
  boundVariables: Readonly<Record<string, string>>
): { effects: Effect[]; boundVariables: Record<string, string> } {
  return restoreShaderEffects(effects, boundVariables, extractShaderEffects(nc)?.effects)
}
