import { createEventHook } from '@vueuse/core'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { nextShownFrame } from '@open-pencil/vue/shared/frame'

import { applyImportedDocument } from '@/app/document/io/imported-document'
import {
  pageProgressUnit,
  type EditorPreparationHandle as DocumentLoadSession
} from '@/app/editor/preparation/types'
import type { EditorStore } from '@/app/editor/session'
import { tellDocumentIn } from '@/app/forevector/versions/app/document-in'
import { rememberedDocumentView } from '@/app/recent-files'
import {
  activeTab,
  createTab,
  getActiveTabId,
  getTabForStore,
  getTabsSnapshot,
  removeTab,
  switchTab,
  type Tab,
  type TabOpenOptions
} from '@/app/tabs/state'

/**
 * A tab a document opens in: a new one, or an untouched empty design in front; never Home. A
 * restored copy is not untouched, though it has no history or source, and may still be on its way
 * to a server. `from` is the tab in front when the open began, which comes back to the front if
 * the open fails.
 */
export type OpeningTab = { store: EditorStore; created: boolean; from: Tab | undefined }

/**
 * The tab a document opens in: the untouched empty design in front, or a new one. Forevector: a
 * document opened behind always gets a new tab, leaving the one in front as it is.
 */
export function reusableTabStore({ activate = true }: TabOpenOptions = {}): OpeningTab {
  const current = activeTab.value
  if (!activate)
    return {
      store: createTab(undefined, undefined, { activate }).store,
      created: true,
      from: current
    }
  const source = current?.store.getSourceIdentity()
  const isUntouched =
    current?.kind === 'document' &&
    current.store.state.documentName === 'Untitled' &&
    !current.store.undo.canUndo &&
    !current.store.hasUnsavedChanges() &&
    current.store.getStorageBinding() === null &&
    source?.path === null &&
    source.handle === null
  if (current && isUntouched) return { store: current.store, created: false, from: current }
  return { store: createTab().store, created: true, from: current }
}

/**
 * After a document failed to open, a tab opened for it closes and the tab in front before it, such
 * as Home, comes back; an empty design it reused stays. `keepRecovery` leaves the recovery copy,
 * as a failed restore must: that copy is the work being restored.
 */
export async function releaseOpeningTab(
  opening: OpeningTab,
  { keepRecovery = false }: { keepRecovery?: boolean } = {}
): Promise<void> {
  if (!opening.created) return
  const tab = getTabForStore(opening.store)
  if (!tab) return
  // The tab goes even when the recovery copy stays behind, which the next start offers again;
  // the open's own error is the one to report.
  if (!keepRecovery) await discardFailedRecovery(tab.store)
  const wasActive = getActiveTabId() === tab.id
  removeTab(tab)
  if (wasActive && opening.from && getTabsSnapshot().includes(opening.from)) {
    switchTab(opening.from.id)
  }
}

async function discardFailedRecovery(store: EditorStore): Promise<void> {
  await store.discardRecovery().catch((error: unknown) => {
    console.warn(
      '[Tabs] Failed to discard the recovery copy of a document that failed to open',
      error
    )
  })
}

const documentReplaced = createEventHook<EditorStore>()

/**
 * Hears a tab's store take another document, as when opening a file reuses an untouched tab,
 * so whatever was kept about the document it showed can be dropped.
 */
export const onTabDocumentReplaced = documentReplaced.on

const documentShown = createEventHook<EditorStore>()

/**
 * Hears a tab show a document it opened, once it is in, bound to where it is stored, and drawn,
 * so what checks a document on opening sees it as the person does.
 */
export const onTabDocumentShown = documentShown.on
/**
 * Puts an imported graph into a tab's store and shows it where it was left, or its first page
 * fitted; `prepare` runs once the document is in, before the page is shown. Forevector: with
 * `activate: false` the tab is behind the one in front and has no canvas, so the page is made
 * current without waiting to be drawn, and placed in view once the tab is first shown.
 */
export async function showImportedGraph(
  store: EditorStore,
  graph: SceneGraph,
  prepare?: () => void | Promise<void>,
  load?: DocumentLoadSession,
  { activate = true }: TabOpenOptions = {}
): Promise<void> {
  load?.update({ phase: 'materializing', detail: store.state.documentName })
  // The page this tab will show is prepared by switchPage below. Preparing the first page in a
  // staging editor would load its fonts twice, and an inactive Cover page stays lazy until used.
  await applyImportedDocument(store, graph, load, { prepare: false })
  void documentReplaced.trigger(store)
  load?.signal.throwIfAborted()
  await prepare?.()
  load?.signal.throwIfAborted()
  // A document opens where it was left; a new one on its first page, fitted.
  const remembered = rememberedDocumentView(store)
  const firstPageId = store.graph.getPages()[0]?.id ?? store.graph.rootId
  const pageId = remembered?.pageId ?? firstPageId
  load?.update({ phase: 'populating-page', detail: store.graph.getNode(pageId)?.name ?? null })
  if (!activate) {
    await showBehind(store, graph, pageId, remembered, load)
    return
  }
  // The view is placed before the first frame counts as shown, so the loader gives way to the
  // page drawn where it opens rather than one that then moves and fills in.
  await store.switchPage(pageId, {
    preparation: load,
    beforePresentation: async () => {
      if (remembered) {
        await nextShownFrame({ signal: load?.signal })
        store.centerOn(remembered.center.x, remembered.center.y, remembered.zoom)
      } else {
        await store.fitCurrentPageToViewport(load?.signal)
      }
    }
  })
  load?.signal.throwIfAborted()
  // Forevector: the document is in; branches arm here, for a tab behind too (`showBehind`).
  tellDocumentIn(store)
  void documentShown.trigger(store)
}

/**
 * Forevector: makes the page current in a tab with no canvas, so tools and agents work on it at
 * once, and places it in view, as `showImportedGraph` does, once a canvas first shows the tab.
 * A tab closed before it is shown never gets a canvas, and its view is never placed.
 */
async function showBehind(
  store: EditorStore,
  graph: SceneGraph,
  pageId: string,
  remembered: ReturnType<typeof rememberedDocumentView>,
  load?: DocumentLoadSession
): Promise<void> {
  const prepared = await store.preparePage(pageId, {
    signal: load?.signal,
    onProgress: (progress) => load?.update({ ...progress, unit: pageProgressUnit(progress.phase) })
  })
  load?.signal.throwIfAborted()
  if (prepared) store.commitPageSwitch(prepared)
  // Forevector: an agent edits a tab it opened behind before anyone shows it.
  tellDocumentIn(store)
  void placeOnceShown(store, graph, remembered)
}

async function placeOnceShown(
  store: EditorStore,
  graph: SceneGraph,
  remembered: ReturnType<typeof rememberedDocumentView>
): Promise<void> {
  await store.canvasReady
  // Another document opened in the tab meanwhile is placed by its own open.
  if (store.graph !== graph) return
  if (remembered && remembered.pageId === store.state.currentPageId) {
    await nextShownFrame()
    store.centerOn(remembered.center.x, remembered.center.y, remembered.zoom)
  } else {
    await store.fitCurrentPageToViewport()
  }
  void documentShown.trigger(store)
}

/** Reports a failed open on its preparation, unless the open was cancelled. */
export function failPreparation(
  load: DocumentLoadSession,
  code: 'read-failed' | 'decode-failed',
  error: unknown
): void {
  if (load.signal.aborted) return
  load.fail({
    code,
    message: errorMessage(error),
    retryable: true
  })
}
