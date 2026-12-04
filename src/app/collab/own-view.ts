/**
 * Forevector: the person's own view holds while others edit, teammates in a room and agents alike.
 * Their edits show in place; the person's page and selection change only where what they show is
 * gone: a selected layer someone deleted leaves the selection quietly, and when the page on screen
 * is deleted the view moves to the page beside it, as deleting a page yourself does, with a toast.
 */
import type { Editor } from '@open-pencil/core'
import { messageStores } from '@open-pencil/vue/i18n'

import { getActiveEditorStoreOrNull } from '@/app/editor/active-store'
import { toast } from '@/app/shell/ui'

type OwnViewEditor = Pick<
  Editor,
  'graph' | 'state' | 'onEditorEvent' | 'select' | 'clearSelection' | 'pageSwitchCount'
>

interface OwnView {
  /** The document's pages in order, as they were before the latest deletion. */
  pages: string[]
}

const views = new WeakMap<OwnViewEditor['state'], OwnView>()

/**
 * The page that takes the place of `pageId` once it is gone: the next one in the order the pages
 * had, else the one before, nearest first. Undefined when none of them is left.
 */
function pageInPlaceOf(editor: OwnViewEditor, pageId: string): string | undefined {
  const pages = views.get(editor.state)?.pages ?? []
  const index = pages.indexOf(pageId)
  if (index === -1) return undefined
  const left = (id: string | undefined): id is string =>
    id !== undefined && editor.graph.getNode(id)?.type === 'CANVAS'
  for (let step = 1; step < pages.length; step++) {
    const after = pages[index + step]
    if (left(after)) return after
    const before = pages[index - step]
    if (left(before)) return before
  }
  return undefined
}

/** Says where the view went, quietly, when it is the document on screen. */
function sayMoved(editor: OwnViewEditor, pageId: string): void {
  if (getActiveEditorStoreOrNull()?.state !== editor.state) return
  const page = editor.graph.getNode(pageId)?.name ?? ''
  toast.info(messageStores.collaboration.get().pageGoneMoved({ page }))
}

/**
 * When the page on screen is gone, the page beside it, which a room's page follower switches to
 * instead of the first page; it says so once. Undefined while the page on screen is still there,
 * or when no page it was beside is left, as when a room's document replaces a file's own pages.
 */
export function replacementForGonePage(editor: OwnViewEditor): string | undefined {
  const current = editor.state.currentPageId
  if (editor.graph.getNode(current)?.type === 'CANVAS') return undefined
  const next = pageInPlaceOf(editor, current)
  if (next) sayMoved(editor, next)
  return next
}

/**
 * Keeps the person's view while others edit `editor`'s document; `switchPage` is the app's, which
 * shows the page. Returns the stop.
 */
export function keepOwnView(
  editor: OwnViewEditor,
  switchPage: (pageId: string) => Promise<void>
): () => void {
  const view: OwnView = { pages: [] }
  views.set(editor.state, view)
  const rememberPages = () => {
    view.pages = editor.graph.getPages().map((page) => page.id)
  }
  rememberPages()

  let pruning = false
  /** Drops layers that are gone from the selection, once the edit that removed them is done. */
  function pruneSelection() {
    if (pruning) return
    pruning = true
    queueMicrotask(() => {
      pruning = false
      const selected = [...editor.state.selectedIds]
      const kept = selected.filter((id) => editor.graph.getNode(id))
      if (kept.length === selected.length) return
      if (kept.length === 0) editor.clearSelection()
      else editor.select(kept)
    })
  }

  /** The page on screen is gone: unless a switch already took the view on, go to its neighbour. */
  function leaveGonePage(pageId: string) {
    const switches = editor.pageSwitchCount()
    queueMicrotask(() => {
      // Deleting a page yourself, or a room following its pages, switches at once.
      if (editor.pageSwitchCount() !== switches || editor.state.currentPageId !== pageId) return
      const next = replacementForGonePage(editor)
      if (next) void switchPage(next)
    })
  }

  const stops = [
    editor.onEditorEvent('node:deleted', (id) => {
      // The page on screen stays in the list until the view leaves it, for finding its neighbour.
      if (id === editor.state.currentPageId) leaveGonePage(id)
      else if (view.pages.includes(id)) view.pages = view.pages.filter((page) => page !== id)
      if (editor.state.selectedIds.has(id)) pruneSelection()
    }),
    editor.onEditorEvent('node:created', (node) => {
      if (node.type === 'CANVAS') rememberPages()
    }),
    editor.onEditorEvent('node:reordered', (_id, parentId) => {
      if (parentId === editor.graph.rootId) rememberPages()
    }),
    editor.onEditorEvent('page:changed', rememberPages),
    editor.onEditorEvent('graph:replaced', rememberPages)
  ]
  return () => {
    for (const stop of stops) stop()
    if (views.get(editor.state) === view) views.delete(editor.state)
  }
}
