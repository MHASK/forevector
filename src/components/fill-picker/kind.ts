import { omit } from 'es-toolkit'

import type { Fill } from '@open-pencil/scene-graph'
import type { FillActions, FillCategory } from '@open-pencil/vue/primitives/Fill'

/** Forevector: the paint types the fill picker's strip offers, as its tabs name them. */
export type FillPickerKind = 'SOLID' | 'GRADIENT' | 'IMAGE' | 'VIDEO' | 'SHADER' | 'MESH'

/** Forevector: the paint types a fill row's segments offer; the rest stay on the picker's tabs. */
export const FILL_SEGMENT_KINDS = ['SOLID', 'GRADIENT', 'IMAGE'] as const

export type FillSegmentKind = (typeof FILL_SEGMENT_KINDS)[number]

/**
 * Forevector: the kind a paint shows as on the picker's tabs and a fill row's segments. A shader
 * or mesh is an image paint of its still frame, but shows as its own kind.
 */
export function activeFillKind(
  category: FillCategory,
  shader: boolean,
  mesh: boolean
): FillPickerKind {
  if (shader) return 'SHADER'
  if (mesh) return 'MESH'
  return category
}

/**
 * Forevector: a paint that leaves a shader or mesh drops the frame it drew, or the paint would
 * still name it and a later Image tab would find the shader or mesh again.
 */
export function withoutFrame(fill: Fill, drawn: boolean): Fill {
  return drawn ? omit(fill, ['imageHash']) : fill
}

/**
 * Forevector: turns a paint into the kind a picker tab or a fill row segment names, the one
 * conversion both share. A shader or mesh is already an image paint, so Image starts an empty
 * one there: `restart` writes the paint again without its frame.
 */
export function convertFillKind(
  kind: FillCategory,
  actions: FillActions,
  drawn: boolean,
  restart: () => void
) {
  if (kind === 'SOLID') actions.toSolid()
  else if (kind === 'GRADIENT') actions.toGradient()
  else if (kind === 'IMAGE') {
    if (drawn) restart()
    else actions.toImage()
  } else actions.toVideo()
}
