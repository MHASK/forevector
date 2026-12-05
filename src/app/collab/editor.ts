import type { RoomEditor } from '@onnich/collab'
import { isFigPagePending, populateWholeFigDocument } from '@onnich/core/io/formats/fig'

import { replacementForGonePage } from '@/app/collab/own-view'
import type { EditorStore } from '@/app/editor/active-store'
import { roomEditGate } from '@/app/forevector/versions/app/hold'

/** A tab's editor as its room sees it. */
export function collabEditor(store: EditorStore): RoomEditor {
  // The first local edit to a file's main goes to a branch; the room hears none of it
  // and keeps main as it was (`versions/app/hold.ts`).
  const gate = roomEditGate(store)
  const subscribe: RoomEditor['onEditorEvent'] = store.onEditorEvent
  return {
    get graph() {
      return gate.graph(store.graph)
    },
    isReadOnly: () => store.state.hostRestrictions.readOnly,
    // The room's layers on a page the tab has not loaded wait for the page to load.
    isPageLoaded: (pageId) => !isFigPagePending(gate.graph(store.graph), pageId),
    // A read-only tab whose role lets it comment still sends its comments.
    canComment: () => store.state.hostRestrictions.comments === true,
    onEditorEvent: (event, handler) => gate.follow(subscribe(event, handler)),
    requestRender: () => store.requestRender(),
    refreshVariables: (scope) => store.refreshVariables(scope),
    refreshDocumentSettings: () => store.refreshDocumentSettings(),
    adoptChanges: (apply) => store.adoptChanges(() => gate.adopt(apply)),
    get currentPageId() {
      return store.state.currentPageId
    },
    // When a peer deleted the page on screen, the view goes to the page beside it, not
    // the room's first page, and says so (`own-view.ts`).
    switchPage: (pageId) => store.switchPage(replacementForGonePage(store) ?? pageId),
    get documentName() {
      return store.state.documentName
    },
    setDocumentName: (name) => {
      store.state.documentName = name
    },
    onDocumentRenamed: (handler) => store.onDocumentRenamed(handler).off,
    // A stored document loads whole before its room's layers reach it.
    loadWholeDocument: () => {
      gate.adopt(() => populateWholeFigDocument(store.graph))
    }
  }
}
