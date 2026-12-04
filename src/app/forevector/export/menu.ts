/**
 * The File and Edit menu items handoff adds, for the browser's menu and the desktop app's alike:
 * Export… (⇧⌘E, every layer set to export), Export selection as JPG, WebP and PDF, and Edit >
 * Copy as (text, SVG, PNG and CSS), the canvas menu's Copy as under the Edit menu as in Figma,
 * and Export selection as HTML project.
 */
import { computed } from 'vue'

import type { BuiltinIOFormatId } from '@open-pencil/core/io'

import type { EditorStore } from '@/app/editor/active-store'
import { createCanvasMenuActions } from '@/app/editor/canvas/menu/actions'
import { openBulkExport } from '@/app/forevector/export/bulk'
import { exportHTMLProject } from '@/app/forevector/export/html-project'
import { selectionCSS } from '@/app/forevector/inspect/css'
import { onCanvasSelection } from '@/app/shell/commands/focused'

export function createHandoffMenuActions(store: EditorStore): Record<string, () => void> {
  const selectedIds = computed(() => store.state.selectedIds)
  const canvas = createCanvasMenuActions(store, selectedIds)
  const exportSelection = (format: BuiltinIOFormatId) => () => {
    if (store.state.selectedIds.size > 0) void store.exportSelection(1, format)
  }
  const whenSelected = (action: () => Promise<void>) =>
    onCanvasSelection(() => {
      if (store.state.selectedIds.size > 0) void action()
    })
  return {
    'export-all': () => openBulkExport(store),
    'export-jpg': exportSelection('jpg'),
    'export-webp': exportSelection('webp'),
    'export-pdf': exportSelection('pdf'),
    // The selection, or the page when nothing is selected, as an HTML project.
    'export-html-project': () => void exportHTMLProject(store),
    'copy-as-text': whenSelected(() =>
      canvas.clipboardWrite(store.copySelectionAsText(canvas.ids()), 'text')
    ),
    'copy-as-svg': whenSelected(async () =>
      canvas.clipboardWrite(await store.copySelectionAsSVG(canvas.ids()), 'SVG')
    ),
    'copy-as-png': whenSelected(canvas.copyAsPNG),
    'copy-as-css': whenSelected(() =>
      canvas.clipboardWrite(selectionCSS(store, canvas.ids()), 'CSS')
    )
  }
}
