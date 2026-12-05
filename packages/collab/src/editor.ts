import type { ColorProfile, DocumentKind, SceneGraph, SceneGraphEvents } from '@onnich/scene-graph'
import type { HistoryChange, UndoEntry } from '@onnich/scene-graph/undo'
import type { BindingScope } from '@onnich/scene-graph/variables'

/** The editor events a room follows to send this peer's edits. */
export interface CollabEditorEvents extends Omit<SceneGraphEvents, 'node:previewUpdated'> {
  'history:changed': (change: HistoryChange, step?: UndoEntry) => void
  /** An edit or batch ended without a step, rolled back or changing nothing. */
  'edit:discarded': () => void
  'document:libraries-changed': () => void
  'document:color-space-changed': (colorSpace: ColorProfile) => void
  'document:kind-changed': (kind: DocumentKind) => void
}

/**
 * What a room needs of the editor it keeps in step: the graph it edits, the events of local
 * edits, and the refreshes a peer's edit asks for. An editor in the app, or a graph a server builds
 * a revision from, with no events and nothing to redraw.
 */
export interface CollabEditor {
  /** The graph the editor shows now; opening another document replaces it. */
  readonly graph: SceneGraph
  /** Whether this peer only receives the room's changes and sends none of its own. */
  isReadOnly(): boolean
  /**
   * Whether a read-only peer still writes comments, as one who may comment but not
   * edit does; its comment threads then reach the room, and nothing else of its own.
   */
  canComment?(): boolean
  onEditorEvent<K extends keyof CollabEditorEvents>(
    event: K,
    handler: CollabEditorEvents[K]
  ): () => void
  /**
   * Whether the editor has loaded a page's layers. The layers the room made on a page
   * it has not loaded wait for the page to load (`overlay/sync.ts`, `pageLoaded`), so joining a
   * room never brings in pages. Every page counts as loaded without it.
   */
  isPageLoaded?(pageId: string): boolean
  /** Redraws after a peer's edit changed the graph. */
  requestRender(): void
  /** Lays out again the layers bound to these variables, after a peer changed them. */
  refreshVariables(scope: BindingScope): void
  /** Applies the document settings a peer changed: libraries, color space, kind. */
  refreshDocumentSettings(): void
}
