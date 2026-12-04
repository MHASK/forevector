import type { HotkeyChord } from '@tanstack/hotkeys'
/**
 * Forevector: View › Preferences › Zoom into selection. With it on, zooming in and out (their
 * keys, View's items and the zoom menu's) keeps the selection in the middle of the canvas; with
 * it off or nothing selected, a step zooms about the middle of the canvas, as before. Kept on
 * this device, as the other View preferences are.
 */
import { invoke } from '@tauri-apps/api/core'
import { useLocalStorage } from '@vueuse/core'

import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import { computeBounds } from '@open-pencil/scene-graph/geometry'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import type { EditorStore } from '@/app/editor/active-store'
import { isTauri } from '@/app/tauri/env'

/** The View › Preferences item, here and in the native menu. */
const MENU_ID = 'zoom-into-selection'

/** Whether zooming keeps the selection in the middle; off as it starts. */
export const zoomIntoSelectionOn = useLocalStorage('forevector:zoom-into-selection', false)

/** Checks or clears the native menu's item, as the preference stands. */
export async function syncNativeZoomIntoSelectionMenu(on: boolean): Promise<void> {
  if (!isTauri()) return
  await invoke('set_native_menu_checked', { id: MENU_ID, checked: on })
}

/** Turns the preference on or off, here and in the native menu. */
export function setZoomIntoSelection(on: boolean): void {
  zoomIntoSelectionOn.value = on
  void syncNativeZoomIntoSelectionMenu(on).catch((error: unknown) => {
    console.error('[Menu] Failed to synchronize the native zoom into selection menu:', error)
  })
}

/** One step in, as the editor's zoom keys take it (`editorShortcuts`); out is the opposite. */
export const ZOOM_IN_STEP = -100
export const ZOOM_OUT_STEP = 100

/** The editor's own keys for a step in (`editorShortcuts`). */
const EDITOR_ZOOM_IN_KEYS: readonly HotkeyChord[] = ['Mod+=', 'Mod+Shift+=']

/** ⌘+ as a numpad, or a layout with a + key of its own, types it; the editor's keys leave it out. */
const ZOOM_IN_PLUS_KEY: HotkeyChord = 'Mod++'

/** Every key that zooms in a step, and the one that zooms out, wherever focus is. */
export const ZOOM_IN_KEYS: readonly HotkeyChord[] = [...EDITOR_ZOOM_IN_KEYS, ZOOM_IN_PLUS_KEY]
export const ZOOM_OUT_KEY: HotkeyChord = 'Mod+-'

/** The editor's zoom keys, each on the canvas or wherever focus is, as the editor binds them. */
const ZOOM_KEYS: readonly {
  id: string
  keys: HotkeyChord | readonly HotkeyChord[]
  delta: number
  global: boolean
}[] = [
  { id: 'zoom-in', keys: EDITOR_ZOOM_IN_KEYS, delta: ZOOM_IN_STEP, global: true },
  { id: 'zoom-out', keys: ZOOM_OUT_KEY, delta: ZOOM_OUT_STEP, global: true },
  { id: 'zoom-in-unmodified', keys: 'Shift+=', delta: ZOOM_IN_STEP, global: false },
  { id: 'zoom-out-unmodified', keys: '-', delta: ZOOM_OUT_STEP, global: false }
]

type ZoomStore = Pick<EditorStore, 'state' | 'graph' | 'centerOn' | 'applyZoom' | 'getViewportSize'>

/** The middle of the selection's box on the page, or null with nothing selected. */
function selectionCenter(store: ZoomStore): Vector | null {
  const nodes = [...store.state.selectedIds].flatMap((id) => {
    const node = store.graph.getNode(id)
    return node ? [node] : []
  })
  if (nodes.length === 0) return null
  const box = computeBounds(nodes.map((node) => getAxisAlignedWorldBounds(node, store.graph)))
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Zooms one step with the selection in the middle; false with the preference off or none. */
export function zoomIntoSelection(store: ZoomStore, delta: number): boolean {
  if (!zoomIntoSelectionOn.value) return false
  const center = selectionCenter(store)
  if (!center) return false
  store.centerOn(center.x, center.y)
  const { width, height } = store.getViewportSize()
  store.applyZoom(delta, width / 2, height / 2)
  return true
}

/** One zoom step: into the selection when the preference says so, else about `x`, `y`. */
export function zoomStep(store: ZoomStore, delta: number, x: number, y: number): void {
  if (!zoomIntoSelection(store, delta)) store.applyZoom(delta, x, y)
}

/**
 * The zoom keys, taken first while Zoom into selection is on and something is selected; and ⌘+
 * typed as a + of its own, which zooms in a step about the middle of the canvas otherwise.
 */
export function zoomShortcuts(store: ZoomStore): EditorShortcut[] {
  const plus: EditorShortcut = {
    id: 'zoom-in-plus',
    keys: ZOOM_IN_PLUS_KEY,
    global: true,
    run: () => {
      const { width, height } = store.getViewportSize()
      zoomStep(store, ZOOM_IN_STEP, width / 2, height / 2)
    }
  }
  return [
    plus,
    ...ZOOM_KEYS.map(({ id, keys, delta, global }) => ({
      id: `${id}-selection`,
      keys,
      global,
      run: () => zoomIntoSelection(store, delta)
    }))
  ]
}
