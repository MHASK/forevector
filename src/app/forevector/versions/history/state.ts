/**
 * Forevector: a tab's open version history, for every file (plans: `diff.md`, SIMPLIFIED FOR
 * DESIGN, History), as upstream's team-file history does it (`src/app/cloud/versions/history.ts`):
 * the document is read-only while the history is open; an entry picked shows in its own read-only
 * editor in place of the document, which carries on beneath; closing shows the document again.
 */
import { shallowRef } from 'vue'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import type { MergeEditor } from '@/app/forevector/versions/engine/types'

import type { HistoryEntry } from './entries'
import { readEntryGraph } from './read'

/** An entry shown in place of the document, in an editor of its own. */
export interface HistoryPreview {
  readonly entry: HistoryEntry
  readonly store: EditorStore
}

export interface FileHistory {
  readonly store: EditorStore
  /** Whether the document was read-only before, as for a viewer, to put back on closing. */
  readonly wasReadOnly: boolean
  readonly preview: HistoryPreview | null
  /** The entry being opened. */
  readonly opening: string | null
  /** Whether the last entry picked could not be opened. */
  readonly failed: boolean
}

const histories = shallowRef<ReadonlyMap<EditorStore, FileHistory>>(new Map())
const loads = new Map<EditorStore, AbortController>()

function update(store: EditorStore, next: FileHistory | null): void {
  const map = new Map(histories.value)
  if (next) map.set(store, next)
  else map.delete(store)
  histories.value = map
}

/** The open history `store` is the document or the shown entry of. */
export function fileHistoryOf(store: EditorStore): FileHistory | undefined {
  const own = histories.value.get(store)
  if (own) return own
  for (const history of histories.value.values()) {
    if (history.preview?.store === store) return history
  }
  return undefined
}

export function isFileHistoryOpen(store: EditorStore): boolean {
  return fileHistoryOf(store) !== undefined
}

/** What the tab of `store` shows: the picked entry while there is one, else the document. */
export function shownHistoryStore(store: EditorStore): EditorStore {
  return histories.value.get(store)?.preview?.store ?? store
}

/** A key that changes whenever the tab of `store` shows another entry or the document again. */
export function historyPreviewKey(store: EditorStore): string {
  return histories.value.get(store)?.preview?.entry.id ?? ''
}

function endPreview(history: FileHistory): void {
  loads.get(history.store)?.abort()
  loads.delete(history.store)
  const preview = history.preview
  if (!preview) return
  preview.store.preparationController.dispose()
  preview.store.dispose()
}

export function openFileHistory(store: EditorStore): void {
  const document = fileHistoryOf(store)?.store ?? store
  if (histories.value.has(document)) return
  update(document, {
    store: document,
    wasReadOnly: document.state.hostRestrictions.readOnly,
    preview: null,
    opening: null,
    failed: false
  })
  document.setReadOnly(true)
}

export function closeFileHistory(store: EditorStore): void {
  const history = fileHistoryOf(store)
  if (!history) return
  endPreview(history)
  update(history.store, null)
  history.store.setReadOnly(history.wasReadOnly)
}

/** Back to the document as it is now, keeping the history open. */
export function showCurrent(store: EditorStore): void {
  const history = fileHistoryOf(store)
  if (!history) return
  endPreview(history)
  update(history.store, { ...history, preview: null, opening: null, failed: false })
}

/** Shows `entry` where the document was, read-only, at the document's page and view. */
export async function showEntry(store: EditorStore, entry: HistoryEntry): Promise<void> {
  const history = fileHistoryOf(store)
  if (!history) return
  const document = history.store
  loads.get(document)?.abort()
  const load = new AbortController()
  loads.set(document, load)
  update(document, { ...history, opening: entry.id, failed: false })
  let preview: EditorStore | null = null
  try {
    const graph = await readEntryGraph(document, entry, load.signal)
    preview = createEditorStore(graph)
    preview.state.documentName = document.state.documentName
    preview.setReadOnly(true)
    await openOnPage(preview, document)
  } catch (error) {
    preview?.dispose()
    if (load.signal.aborted) return
    const current = fileHistoryOf(document)
    if (current) update(document, { ...current, opening: null, failed: true })
    console.warn('[Versions] Opening a version failed:', error)
    return
  }
  const current = fileHistoryOf(document)
  if (load.signal.aborted || !current) {
    preview.dispose()
    return
  }
  loads.delete(document)
  endPreview(current)
  update(document, { ...current, preview: { entry, store: preview }, opening: null })
  void keepPlace(preview, document).catch(() => undefined)
}

/** The page of `preview` to show: the document's, where the entry has it, else its first. */
function shownPage(preview: EditorStore, document: EditorStore) {
  const page = preview.graph.getNode(document.state.currentPageId)
  return page?.type === 'CANVAS' ? page : preview.graph.getPages().at(0)
}

/**
 * Puts `preview` on the page it shows with that page's layers read, before it shows: a read
 * `.fig` reads its pages as they are first shown, and the layers list is built when it shows.
 */
async function openOnPage(preview: EditorStore, document: EditorStore): Promise<void> {
  const page = shownPage(preview, document)
  if (!page) return
  preview.state.currentPageId = page.id
  await preview.loadPageNodes(page.id)
}

/** The shown entry opens on the document's page, at its view, where the entry has that page. */
async function keepPlace(preview: EditorStore, document: EditorStore): Promise<void> {
  const { currentPageId, panX, panY, zoom } = document.state
  const shown = shownPage(preview, document)
  if (!shown) return
  await preview.canvasReady
  // Lays out the page with its fonts, now there is a canvas to measure text with.
  await preview.switchPage(shown.id)
  if (shown.id !== currentPageId || preview.state.currentPageId !== shown.id) return
  Object.assign(preview.state, { panX, panY, zoom })
  preview.requestRepaint()
}

/** The engine's hold on a document's editor: its graph, one undo step per edit, a repaint. */
export function storeEditor(store: EditorStore): MergeEditor {
  return {
    graph: store.graph,
    recordEdit: (options, run) => store.recordEdit(options, run),
    requestRender: () => store.requestRender()
  }
}
