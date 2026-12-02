import IconLucideFrame from '~icons/lucide/frame'
import IconLucidePenTool from '~icons/lucide/pen-tool'
import IconLucidePresentation from '~icons/lucide/presentation'
import IconLucideStickyNote from '~icons/lucide/sticky-note'

import type { DocumentKind } from '@open-pencil/scene-graph'

/**
 * Forevector: a kind of file a list shows: one of the editor's, or a canvas project of HTML
 * artboards, which opens in the canvas rather than the editor.
 */
export type ListedDocumentKind = DocumentKind | 'canvas'

/**
 * The icon each kind of document shows: on Home's create buttons, before its files' names, and on
 * its tab.
 */
export const DOCUMENT_KIND_ICONS = {
  design: IconLucidePenTool,
  board: IconLucideStickyNote,
  slides: IconLucidePresentation,
  // Forevector: canvas projects.
  canvas: IconLucideFrame
} as const satisfies Record<ListedDocumentKind, unknown>
