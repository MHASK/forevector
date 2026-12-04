import { reactive } from 'vue'

import type { Fill } from '@open-pencil/scene-graph'
import type { MeshPaint } from '@open-pencil/scene-graph/mesh'
import type { ShaderPaint } from '@open-pencil/scene-graph/shaders'

import { fillLabel } from '@/components/properties/fill-label'

/**
 * Forevector: how a fill row lays out under its type segments: a colour row (`PAINT`), or the
 * measured image row with its thumbnail (`MEDIA`), which an image, video or shader fill takes.
 */
export type FillRowLayout = 'PAINT' | 'MEDIA'

/** Forevector: the layout a fill's row takes; a mesh keeps its colour row. */
export function fillRowLayout(
  fill: Fill,
  shader: ShaderPaint | null,
  mesh: MeshPaint | null
): FillRowLayout {
  if (shader) return 'MEDIA'
  if (mesh) return 'PAINT'
  return fill.type === 'IMAGE' || fill.type === 'VIDEO' ? 'MEDIA' : 'PAINT'
}

/**
 * Forevector: the media an image row replaces, takes out and frames: an image or clip, not a
 * shader's or mesh's frame.
 */
export function fillMedia(fill: Fill, drawn: boolean): 'IMAGE' | 'VIDEO' | null {
  if (drawn) return null
  return fill.type === 'IMAGE' || fill.type === 'VIDEO' ? fill.type : null
}

/**
 * Forevector: the name an image row shows. We keep no file name for an image or clip, so it says
 * Image or Video; a shader is named by its effects, other paints as their colour row names them.
 */
export function fillMediaName(
  fill: Fill,
  shader: ShaderPaint | null,
  mesh: MeshPaint | null,
  names: { image: string; video: string }
): string {
  if (!shader && fill.type === 'IMAGE') return names.image
  if (!shader && fill.type === 'VIDEO') return names.video
  return fillLabel(fill, undefined, shader, mesh)
}

/**
 * Forevector: a row keeps the layout its picker opened with while the picker is open: the layout
 * holds the picker's trigger, so changing the paint type in the picker would otherwise close it.
 * The row takes its new layout once the picker closes. Keyed by the selection, so a picker put
 * away with its layer leaves nothing held for another.
 */
export function useHeldFillRowLayouts() {
  const held = reactive(new Map<string, FillRowLayout>())
  const key = (nodeIds: readonly string[], index: number) => `${nodeIds.join(',')}:${index}`

  function hold(nodeIds: readonly string[], index: number, layout: FillRowLayout | null) {
    if (layout) held.set(key(nodeIds, index), layout)
    else held.delete(key(nodeIds, index))
  }

  function layout(nodeIds: readonly string[], index: number, current: FillRowLayout) {
    return held.get(key(nodeIds, index)) ?? current
  }

  return { hold, layout }
}
