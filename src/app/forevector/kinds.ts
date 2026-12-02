import type { DocumentKind } from '@open-pencil/scene-graph'

/**
 * The kinds of file Forevector offers to make: Design only, for now. Boards and slides come back
 * once they stand beside FigJam and Figma Slides; the canvas (HTML artboards with an agent) is
 * folding into Design files. Files of every kind still open, so nothing made before is lost.
 */
export const OFFERED_KINDS: readonly DocumentKind[] = ['design']

export function offersKind(kind: DocumentKind): boolean {
  return OFFERED_KINDS.includes(kind)
}

/** Whether a new canvas is offered anywhere; existing canvases still open. */
export const OFFERS_CANVAS = false
