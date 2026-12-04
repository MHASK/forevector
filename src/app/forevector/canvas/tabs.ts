/**
 * Canvas projects in the desktop app's tabs, as Figma's desktop app gives each file a tab. One
 * canvas view serves every canvas tab, and stays mounted behind Home, so going to Home and back
 * reloads nothing. Switching between canvas tabs puts the canvas's state away (project, page,
 * camera, selection, tool, undo history, live room) and brings the other tab's back; a live
 * room keeps syncing while its tab is behind.
 *
 * The web app has no tabs: its canvas is the `/canvas` page, as before.
 */
import { computed, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { cloudCanvasLinkOf } from '@/app/cloud/integration'
import {
  activeTab,
  activeTabId,
  allTabs,
  createCanvasTab,
  createHomeTab,
  getTabById,
  type TabKind
} from '@/app/tabs'
import { IS_BROWSER, IS_TAURI } from '@/constants'

import { fvMessages } from '../messages'
import { loadCloudCanvas } from './cloud'
import { canWrite, takeBridgeToken } from './files'
import { joinLive, liveRoom, type LiveRoom } from './live'
import { openURLProject, type CanvasProject } from './project'
import { sampleProject } from './sample'
import {
  camera,
  clearSelection,
  focusedBoard,
  focusFit,
  openProject,
  pageId,
  project,
  projectError,
  putHistory,
  revision,
  saveState,
  select,
  selectedBoard,
  selectedNote,
  selectNote,
  stopEditing,
  takeHistory,
  tool,
  viewMode,
  bump,
  type CanvasHistory
} from './state'
import type { CanvasTool } from './tools'

/**
 * Whether the app shows tabs: the desktop app does. A development build shows them in the
 * browser too with `?tabs`, to try them without building the desktop app.
 */
export const SHOWS_TABS =
  IS_TAURI ||
  (import.meta.env.DEV && IS_BROWSER && new URLSearchParams(window.location.search).has('tabs'))

/** Whether the canvas is what the window shows: always on the web, its tabs on the desktop. */
export const canvasInFront = computed(() => !SHOWS_TABS || activeTab.value?.kind === 'canvas')

/**
 * What is in front, for where agents' questions show (`asks/placement.ts`): the canvas while it
 * is, else the active tab; the web's canvas page has no tab of its own.
 */
export const canvasAskFront = computed<TabKind | undefined>(() =>
  canvasInFront.value ? 'canvas' : activeTab.value?.kind
)

interface CanvasSession {
  project: CanvasProject | null
  pageId: string
  viewMode: 'canvas' | 'focused'
  focusedBoard: string | null
  focusFit: 'fill' | 'fit'
  camera: { x: number; y: number; zoom: number }
  selectedBoard: string | null
  selectedNote: string | null
  tool: CanvasTool
  history: CanvasHistory
  room: LiveRoom | null
}

const EMPTY: CanvasSession = {
  project: null,
  pageId: 'page-1',
  viewMode: 'canvas',
  focusedBoard: null,
  focusFit: 'fit',
  camera: { x: 0, y: 0, zoom: 1 },
  selectedBoard: null,
  selectedNote: null,
  tool: 'SELECT',
  history: { undo: [], redo: [] },
  room: null
}

/** Each canvas tab's state while another tab is in front, by tab id. */
const sessions = new Map<string, CanvasSession>()

function capture(): CanvasSession {
  return {
    project: project.value,
    pageId: pageId.value,
    viewMode: viewMode.value === 'focused' ? 'focused' : 'canvas',
    focusedBoard: focusedBoard.value,
    focusFit: focusFit.value,
    camera: { ...camera.value },
    selectedBoard: selectedBoard.value,
    selectedNote: selectedNote.value,
    tool: tool.value,
    history: takeHistory(),
    room: liveRoom.value
  }
}

function restore(session: CanvasSession): void {
  stopEditing()
  clearSelection()
  project.value = session.project
  projectError.value = null
  pageId.value = session.pageId
  viewMode.value = session.viewMode
  focusedBoard.value = session.focusedBoard
  focusFit.value = session.focusFit
  camera.value = { ...session.camera }
  tool.value = session.tool
  putHistory(session.history)
  liveRoom.value = session.room
  saveState.value = session.project && canWrite(session.project.source) ? 'saved' : 'memory'
  if (session.selectedNote) selectNote(session.selectedNote)
  else if (session.selectedBoard) select(session.selectedBoard)
  bump()
}

/** A number per project, so the canvas view starts afresh when the project it shows changes. */
const keys = new WeakMap<CanvasProject, number>()
let nextKey = 1
export function projectKey(current: CanvasProject | null): number {
  if (!current) return 0
  let key = keys.get(current)
  if (!key) {
    key = nextKey++
    keys.set(current, key)
  }
  return key
}

const isCanvasTab = (id: string | undefined) => !!id && getTabById(id)?.kind === 'canvas'

if (SHOWS_TABS) {
  // Synchronously, as the tab changes: nothing renders the other tab's canvas in between.
  watch(
    activeTabId,
    (next, previous) => {
      if (isCanvasTab(previous) && sessions.has(previous)) sessions.set(previous, capture())
      if (!isCanvasTab(next)) return
      restore(sessions.get(next) ?? EMPTY)
      sessions.set(next, sessions.get(next) ?? EMPTY)
    },
    { flush: 'sync' }
  )
  // A closed tab's canvas goes, and its live room with it.
  watch(
    () => allTabs.value.map((tab) => tab.id),
    (ids) => {
      for (const [id, session] of sessions) {
        if (ids.includes(id)) continue
        session.room?.stop()
        sessions.delete(id)
      }
    },
    { flush: 'sync' }
  )
  // The tab is named for its project, and follows a rename.
  watch([activeTabId, revision], () => {
    const tab = activeTab.value
    if (tab?.kind !== 'canvas' || !project.value) return
    const title = project.value.manifest.title?.trim()
    if (title && tab.store.state.documentName !== title) tab.store.state.documentName = title
  })
}

/**
 * Opens a canvas: in a tab of its own on the desktop, then whatever `load` gives (a folder, a
 * link, a sample); a load that fails leaves the tab's empty canvas with the error.
 */
export function openCanvasTab(
  name: string,
  load?: () => CanvasProject | Promise<CanvasProject>
): void {
  const tab = createCanvasTab(name)
  if (!load) return
  void (async () => {
    try {
      const next = await load()
      if (activeTabId.value === tab.id) openProject(next)
      else {
        const session = sessions.get(tab.id)
        if (session) sessions.set(tab.id, { ...session, project: next })
      }
    } catch (error) {
      if (activeTabId.value === tab.id) projectError.value = errorMessage(error)
    }
  })()
}

/**
 * On the desktop, a canvas address (a team canvas's link, a project's address, a live room, the
 * sample) opens in a tab of its own, as Figma's desktop app opens a file link; true when it did,
 * and the window then shows its tabs. The web's canvas page reads the address itself.
 */
export function routeCanvasToTab(query: Readonly<Record<string, unknown>>): boolean {
  if (!SHOWS_TABS) return false
  const text = (key: string) => {
    const value = query[key]
    return typeof value === 'string' ? value : null
  }
  const link = cloudCanvasLinkOf(query)
  const src = text('src')
  const room = text('room')
  if (link) openCanvasTab(fvMessages.canvasTab, () => loadCloudCanvas(link))
  else if (src) {
    takeBridgeToken(src)
    openCanvasTab(fvMessages.canvasTab, () => openURLProject(src))
  } else if (room) {
    openCanvasTab(fvMessages.canvasTab)
    joinLive(room)
  } else if (query.sample !== undefined) openCanvasTab(fvMessages.canvasTab, sampleProject)
  else openCanvasTab(fvMessages.canvasTab)
  return true
}

/** Home: its tab on the desktop, the file browser on the web. */
export function showHome(goToFiles: () => void): void {
  if (SHOWS_TABS) createHomeTab()
  else goToFiles()
}
