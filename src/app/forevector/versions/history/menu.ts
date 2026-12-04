/**
 * Forevector: "Restore this layer", the canvas menu's item while the version history shows an
 * entry: each selected layer comes back into the document as the entry has it, as one undo step.
 */
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import type { EditorStore } from '@/app/editor/session'
import { toast } from '@/app/shell/ui'

import { restoreLayer } from './restore'
import { fileHistoryOf } from './state'

export interface RestoreLayerCopy {
  readonly restoreLayer: string
  restoredLayer(values: { name: string }): string
  readonly restoreLayerFailed: string
}

/** The canvas menu's entries for `store`: "Restore this layer" while it shows a history entry. */
export function restoreLayerEntries(
  store: EditorStore,
  selectedIds: Iterable<string>,
  copy: RestoreLayerCopy
): MenuEntry[] {
  const history = fileHistoryOf(store)
  if (history?.preview?.store !== store) return []
  const ids = [...selectedIds]
  return [
    { separator: true },
    {
      label: copy.restoreLayer,
      testId: 'context-restore-layer',
      disabled: ids.length === 0,
      action: () => {
        for (const id of ids) {
          const name = store.graph.getNode(id)?.name ?? id
          const result = restoreLayer(store, id, copy.restoredLayer({ name }))
          if (result.refusal) toast.error(copy.restoreLayerFailed)
          else toast.info(copy.restoredLayer({ name }))
        }
      }
    }
  ]
}
