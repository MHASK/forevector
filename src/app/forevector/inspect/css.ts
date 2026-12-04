/**
 * A layer's CSS as Dev Mode shows it and Copy as CSS writes it: the declarations the DOM/CSS
 * projection gives the layer's own box, variables as `var(--name)`, in the person's units.
 */
import { sceneNodeToDesignDocument, type DesignElement } from '@open-pencil/dom-css/export'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { drawnShaderEffects } from '@open-pencil/scene-graph/shaders'

import { convertCSSLengths, inspectUnits, type InspectUnits } from './units'

type DesignStyleDeclaration = NonNullable<DesignElement['inlineStyle']>

/** The layer's own declarations, without its children, or null when it draws nothing. */
export function layerDeclarations(
  graph: SceneGraph,
  nodeId: string
): DesignStyleDeclaration | null {
  const document = sceneNodeToDesignDocument(graph, nodeId, {
    includeSourceIds: false,
    withoutChildren: true
  })
  const root = document.children.at(0)
  if (root?.type !== 'element') return null
  return root.inlineStyle ?? {}
}

/** Declarations one per line, as a stylesheet's body holds them. */
export function declarationsCSS(style: DesignStyleDeclaration, units: InspectUnits): string {
  return convertCSSLengths(
    Object.entries(style)
      .map(([property, value]) => `${property}: ${value};`)
      .join('\n'),
    units
  )
}

/** A comment's text, kept from closing the comment early. */
function commentText(text: string): string {
  return text.replaceAll('*/', '* /')
}

/** A shader effect's kind as a person reads it, such as `Chromatic aberration`. */
function shaderEffectName(kind: string): string {
  const words = kind.toLowerCase().replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * What CSS cannot draw of a layer, as a comment after its declarations: its shader effects,
 * which run its pixels through a shader. Null when CSS draws all of it.
 */
export function inexpressibleCSSNote(node: Pick<SceneNode, 'effects'>): string | null {
  const kinds = drawnShaderEffects(node.effects).map((effect) =>
    shaderEffectName(effect.shader.kind)
  )
  if (kinds.length === 0) return null
  const names = [...new Set(kinds)].join(', ')
  return `/* CSS cannot draw the shader effects (${names}); export the layer as an image to keep them. */`
}

/**
 * The CSS of each layer under a comment naming it, as Figma's Copy as code writes it; empty when
 * none draws anything.
 */
export function layersCSS(
  graph: SceneGraph,
  nodeIds: readonly string[],
  units: InspectUnits
): string {
  return nodeIds
    .flatMap((id) => {
      const node = graph.getNode(id)
      const style = node ? layerDeclarations(graph, id) : null
      if (!node || !style) return []
      const note = inexpressibleCSSNote(node)
      const declarations = declarationsCSS(style, units)
      return [`/* ${commentText(node.name)} */\n${declarations}${note ? `\n${note}` : ''}`]
    })
    .join('\n\n')
}

/** The selection's CSS for Copy as CSS, in Dev Mode's units; null when none draws anything. */
export function selectionCSS(source: { graph: SceneGraph }, ids: readonly string[]): string | null {
  return layersCSS(source.graph, ids, inspectUnits.value) || null
}
