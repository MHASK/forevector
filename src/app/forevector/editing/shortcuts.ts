import { computed } from 'vue'

import type { SceneNode } from '@open-pencil/scene-graph'
import { collapseAllLayers } from '@open-pencil/vue/editor/events'
import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { getActiveEditorStore, type EditorStore } from '@/app/editor/active-store'
import { createCanvasMenuActions } from '@/app/editor/canvas/menu/actions'
import { COPY_AS_PNG_SHORTCUT } from '@/app/editor/canvas/menu/registry'
import { pasteClipboardToReplace } from '@/app/editor/clipboard/paste/replace'
import { copySelectionCode, type CopyCodeFormat } from '@/app/forevector/export/copy-as'
import { toggleShortcutSheet } from '@/app/forevector/shortcuts/sheet'
import { showLeftPanel } from '@/app/forevector/workspace'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

import {
  COLLAPSE_LAYERS_KEYS,
  COPY_AS_REACT_KEYS,
  COPY_AS_TAILWIND_KEYS,
  COPY_LINK_KEYS,
  DESELECT_KEYS,
  layoutGuidesKeys,
  PASTE_OVER_KEYS,
  RESIZE_TO_FIT_KEYS,
  SHORTCUT_SHEET_KEYS,
  SHOW_BRAND_PANEL_KEYS,
  SHOW_FILE_PANEL_KEYS
} from './keys'
import { copyLayerLink } from './link'
import { pasteClipboardOver } from './paste'
import { zoomShortcuts } from './zoom'

function selectedNodes(store: EditorStore): SceneNode[] {
  return [...store.state.selectedIds].flatMap((id) => {
    const node = store.graph.getNode(id)
    return node ? [node] : []
  })
}

/** Resize to fit for the selected frames and groups; false when none has layers to fit. */
export function resizeSelectionToFit(store: EditorStore): boolean {
  return store.resizeToFit(selectedNodes(store))
}

/** View › Layout guides: shows or hides every frame's layout guides on this document's canvas. */
export function toggleLayoutGuides(store: EditorStore) {
  store.state.showLayoutGuides = store.state.showLayoutGuides === false
  store.requestRender()
}

/** The selection's code in `format`, as the canvas menu's Copy as writes it. */
function copyCode(store: EditorStore, format: CopyCodeFormat) {
  void copySelectionCode(store.graph, [...store.state.selectedIds], format)
}

/**
 * The editing keys Tomadora adds, as Figma has them: Resize to fit, Paste over selection, Paste
 * to replace, Collapse layers, Layout guides, and Copy link; and the zoom keys again, which zoom
 * into the selection while View › Preferences says so (`./zoom`). Then the reference's: Deselect,
 * the Copy as keys the canvas menu shows (PNG, Tailwind, React), the left panel's File and
 * Brand, and the keyboard shortcuts sheet.
 */
export function editingShortcuts(store: EditorStore): EditorShortcut[] {
  const pasteToReplace = appMenuShortcut('paste-to-replace')
  const canvas = createCanvasMenuActions(
    store,
    computed(() => store.state.selectedIds)
  )
  return [
    {
      id: 'resize-to-fit',
      keys: RESIZE_TO_FIT_KEYS,
      run: () => resizeSelectionToFit(store)
    },
    {
      id: 'paste-over-selection',
      keys: PASTE_OVER_KEYS,
      run: () => void pasteClipboardOver(store)
    },
    ...(pasteToReplace
      ? [
          {
            id: 'paste-to-replace',
            keys: pasteToReplace,
            run: () => void pasteClipboardToReplace(store)
          }
        ]
      : []),
    {
      id: 'collapse-layers',
      keys: COLLAPSE_LAYERS_KEYS,
      // The Layers panel listens on the active document's own store.
      run: () => collapseAllLayers(getActiveEditorStore())
    },
    {
      id: 'toggle-layout-guides',
      keys: layoutGuidesKeys(),
      run: () => toggleLayoutGuides(store)
    },
    {
      id: 'copy-link',
      keys: COPY_LINK_KEYS,
      run: () => void copyLayerLink(store)
    },
    ...zoomShortcuts(store),
    { id: 'deselect', keys: DESELECT_KEYS, run: () => store.clearSelection() },
    {
      id: 'copy-as-png',
      keys: COPY_AS_PNG_SHORTCUT,
      run: () => {
        if (store.state.selectedIds.size > 0) void canvas.copyAsPNG()
      }
    },
    { id: 'copy-as-tailwind', keys: COPY_AS_TAILWIND_KEYS, run: () => copyCode(store, 'tailwind') },
    { id: 'copy-as-react', keys: COPY_AS_REACT_KEYS, run: () => copyCode(store, 'react') },
    { id: 'show-file-panel', keys: SHOW_FILE_PANEL_KEYS, run: () => showLeftPanel('file') },
    { id: 'show-brand-panel', keys: SHOW_BRAND_PANEL_KEYS, run: () => showLeftPanel('brand') },
    // In a field too, so the sheet's own search closes it again.
    {
      id: 'keyboard-shortcuts',
      keys: SHORTCUT_SHEET_KEYS,
      run: toggleShortcutSheet,
      global: true
    }
  ]
}
